import { expect, test } from '@playwright/test';
import { api, generateCpf, randomPlate } from './helpers';

// Lembretes de serviço: o escritório configura os prazos e vê quem chamar, com a mensagem pronta pro WhatsApp.

test('escritório configura prazo, vê o cliente vencendo, abre a mensagem e marca como lembrado', async ({ page }) => {
  await page.goto('/lembretes');
  await expect(page.getByRole('heading', { name: 'Falta dizer os prazos' })).toBeVisible();
  await page.getByRole('button', { name: 'Configurar prazos' }).click();
  await expect(page).toHaveURL(/\/lembretes\/prazos$/);

  // modelos prontos de uma vez
  await page.getByRole('button', { name: /Adicionar todos/ }).click();
  await expect(page.getByText('Troca de óleo', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Modelos prontos' })).toHaveCount(0);

  // um prazo próprio, curto, para o teste vencer logo (só KM: média padrão de 1.000 km por mês)
  await page.getByRole('button', { name: 'Novo' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Nome do serviço').fill('Rodízio de pneus');
  await sheet.getByLabel('Ou a cada (km)').fill('100');
  await sheet.getByLabel(/Palavras que aparecem na OS/).fill('rodizio pneu');
  await sheet.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Rodízio de pneus', { exact: true })).toBeVisible();
  await expect(page.getByText('a cada 100 km')).toBeVisible();

  // uma visita concluída com esse serviço
  const client = await api(page, 'POST', '/clients', { name: 'Maria Lembrete', phone: '+5514999991111', cpf: generateCpf(), address: 'Rua B, 2' });
  const plate = randomPlate();
  const car = await api(page, 'POST', '/cars', {
    plate, brand: 'Volkswagen', model: 'Gol', year: 2015, fuel_type: 'flex', color: 'Prata',
    chassis: '9BWZZZ377VT004251', mileage_in: 120000, client_id: client.json.client_id,
  });
  const order = await api(page, 'POST', '/service_orders', { car_id: car.json.car_id, client_complaint: 'Revisão', mileage_in: 120000 });
  const orderId = order.json.service_order_id;
  expect((await api(page, 'POST', `/service_orders/${orderId}/services`, { description: 'Rodízio dos pneus' })).status).toBe(201);
  expect((await api(page, 'PATCH', `/service_orders/${orderId}/finish`, {})).status).toBe(200);

  await page.goto('/lembretes');
  const card = page.getByTestId('reminder-card').filter({ hasText: plate });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Rodízio de pneus · Vence em \d dias/)).toBeVisible();
  await expect(card.getByText('Cliente: Maria Lembrete')).toBeVisible();

  await card.getByRole('button', { name: 'Mandar mensagem' }).click();
  const msg = page.getByRole('dialog');
  await expect(msg.getByLabel('Mensagem')).toHaveValue(/^Olá, Maria! .*seu Volkswagen Gol fez rodízio de pneus com a gente/);
  const link = msg.getByRole('link', { name: 'Abrir no WhatsApp' });
  await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/5514999991111\?text=Ol%C3%A1%2C%20Maria!/);
  await msg.getByLabel('Anotação (opcional)').fill('vai passar sexta');
  await msg.getByRole('button', { name: 'Já mandei, marcar como lembrado' }).click();

  await expect(page.getByTestId('reminder-card').filter({ hasText: plate })).toHaveCount(0);
  await page.getByRole('tab', { name: /Já lembrados/ }).click();
  const reminded = page.getByTestId('reminder-card').filter({ hasText: plate });
  await expect(reminded.getByText(/Lembrado em .*: vai passar sexta/)).toBeVisible();

  // desfazer volta pra lista
  await reminded.getByRole('button', { name: 'Desfazer' }).click();
  await page.getByRole('tab', { name: /Para lembrar/ }).click();
  await expect(page.getByTestId('reminder-card').filter({ hasText: plate })).toBeVisible();
});
