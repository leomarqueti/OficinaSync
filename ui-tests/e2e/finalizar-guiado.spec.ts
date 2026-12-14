import { expect, test, type Page } from '@playwright/test';
import { api, generateCpf, randomPlate } from './helpers';

// Finalização da OS no padrão da abertura guiada: uma pergunta por tela, texto e fotos não se perdem.

async function completeOrder(page: Page): Promise<number> {
  await page.goto('/dashboard');
  const client = await api(page, 'POST', '/clients', {
    name: 'Cliente Finalizar',
    phone: '+5514999990000',
    cpf: generateCpf(),
    address: 'Rua A, 1',
  });
  const car = await api(page, 'POST', '/cars', {
    plate: randomPlate(),
    brand: 'Volkswagen',
    model: 'Gol',
    year: 2015,
    fuel_type: 'flex',
    color: 'Prata',
    chassis: '9BWZZZ377VT004251',
    mileage_in: 120000,
    client_id: client.json.client_id,
  });
  const order = await api(page, 'POST', '/service_orders', { car_id: car.json.car_id, client_complaint: 'Falhando' });
  return order.json.service_order_id as number;
}

async function takePhotos(page: Page, count: number) {
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', { name: /^tirar foto d/i }).click();
    const camera = page.getByRole('dialog', { name: /câmera/i });
    await expect(camera.locator('video')).toBeVisible();
    await camera.getByRole('button', { name: 'Disparar' }).click();
    await expect(camera).toHaveCount(0);
  }
}

/** As 6 áreas do checklist de saída, na ordem das telas (espelho de exitChecklist.ts). */
const AREAS: { title: string; photo: string | null }[] = [
  { title: 'Interior da frente', photo: 'foto do interior da frente' },
  { title: 'Interior de trás', photo: 'foto do interior de trás' },
  { title: 'Motor', photo: 'foto do motor' },
  { title: 'Porta-malas', photo: 'foto do porta-malas' },
  { title: 'Painel ligado', photo: 'foto do painel ligado' },
  { title: 'Tudo fechado', photo: null },
];

async function shoot(page: Page, buttonName: string) {
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  const camera = page.getByRole('dialog', { name: /câmera/i });
  await expect(camera.locator('video')).toBeVisible();
  await camera.getByRole('button', { name: 'Disparar' }).click();
  await expect(camera).toHaveCount(0);
}

/** Uma área do checklist (já na tela dela): foto pela câmera embutida + todos os itens, e avança. */
async function doArea(page: Page, area: (typeof AREAS)[number], last: boolean) {
  await expect(page.getByRole('heading', { name: area.title, exact: true })).toBeVisible();
  await expect(page.getByText('Só a equipe vê')).toBeVisible();
  if (area.photo) await shoot(page, `Tirar ${area.photo}`);
  const items = page.getByRole('checkbox');
  for (let i = 0; i < (await items.count()); i++) await items.nth(i).click();
  await page.getByRole('button', { name: last ? 'Continuar' : 'Próxima área', exact: true }).click();
}

async function doAreas(page: Page, from = 0) {
  for (let i = from; i < AREAS.length; i++) await doArea(page, AREAS[i], i === AREAS.length - 1);
}

/** Do veredito até a primeira área do checklist (texto em branco). */
async function startFinish(page: Page) {
  const orderId = await completeOrder(page);
  await page.goto(`/os/${orderId}/finalizar`);
  await page.getByRole('button', { name: 'Resolvido', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  return orderId;
}

test.describe('finalizar OS no passo a passo', () => {
  test('texto e fotos não se perdem se o app recarregar; finaliza com as 4 fotos de saída', async ({ page }) => {
    const orderId = await completeOrder(page);
    await page.goto(`/os/${orderId}/finalizar`);

    await expect(page.getByRole('heading', { name: /como terminou/i })).toBeVisible();
    await page.getByRole('button', { name: 'Resolvido', exact: true }).click();

    await expect(page.getByRole('heading', { name: /qual era a causa/i })).toBeVisible();
    await page.getByRole('textbox').fill('Vela gasta');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByRole('heading', { name: /como o carro saiu/i })).toBeVisible();
    await page.getByRole('textbox').fill('Motor redondo');

    // o app fecha/recarrega: o texto escrito volta
    await page.reload();
    await expect(page.getByRole('heading', { name: /como o carro saiu/i })).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveValue('Motor redondo');
    await page.getByRole('button', { name: 'Continuar' }).click();

    // checklist de saída: uma área por tela; foto e itens sobrevivem ao recarregar
    await doArea(page, AREAS[0], false);
    await expect(page.getByRole('heading', { name: 'Interior de trás', exact: true })).toBeVisible();
    await shoot(page, 'Tirar foto do interior de trás');
    await page.getByRole('checkbox').first().click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Interior de trás', exact: true })).toBeVisible();
    await expect(page.getByRole('checkbox', { checked: false })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Refazer foto do interior de trás' })).toBeVisible();
    await page.getByRole('button', { name: 'Próxima área', exact: true }).click();
    await doAreas(page, 2);

    // fotos de saída (essas vão pro cliente): câmera embutida, galeria disponível, sobrevivem ao recarregar
    await expect(page.getByRole('heading', { name: /fotos de saída/i })).toBeVisible();
    expect(await page.getByText('Escolher da galeria').locator('input').getAttribute('capture')).toBeNull();
    await takePhotos(page, 2);
    await page.reload();
    await expect(page.getByRole('button', { name: /tirar foto do lado esquerdo/i })).toBeVisible();
    await takePhotos(page, 2);
    await page.getByRole('button', { name: 'Conferir', exact: true }).click();

    await expect(page.getByText('Vela gasta')).toBeVisible();
    await expect(page.getByText('6 de 6 áreas · 11 de 11 itens')).toBeVisible();
    await expect(page.getByText('Motor redondo')).toBeVisible();
    await page.getByRole('button', { name: 'Finalizar OS' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const order = (await api(page, 'GET', `/service_orders/${orderId}`)).json;
    expect(order.status).toBe('done');
    expect(order.root_cause).toBe('Vela gasta');
    expect(order.conclusion).toBe('Motor redondo');
    expect(order.final_verdict).toBe('resolved');
    const labels = (type: string) =>
      order.sections
        .find((s: { type: string }) => s.type === type)
        .medias.map((m: { label: string }) => m.label)
        .sort();
    // pro cliente: só as 4 de fora
    expect(labels('final')).toEqual(['Frente na saída', 'Lado direito na saída', 'Lado esquerdo na saída', 'Traseira na saída']);
    // interno: as 5 fotos das áreas, em etapa que não é publicada
    expect(labels('exit_check')).toEqual([
      'Interior da frente na saída',
      'Interior de trás na saída',
      'Motor na saída',
      'Painel ligado na saída',
      'Porta-malas na saída',
    ]);
    expect(order.sections.find((s: { type: string }) => s.type === 'exit_check').status).toBe('draft');
    expect(order.exit_checklist.checked).toHaveLength(11);

    // a página do cliente não mostra nada do checklist
    await page.goto(order.public_url.replace(/^https?:\/\/[^/]+/, ''));
    await expect(page.getByText(/frente na saída/i).first()).toBeVisible();
    await expect(page.getByText(/motor na saída|interior da frente|checklist de saída/i)).toHaveCount(0);

    // a equipe vê o checklist na tela da OS
    await page.goto(`/os/${orderId}`);
    const card = page.getByRole('region', { name: 'Checklist de saída' });
    await expect(card).toBeVisible();
    await expect(card.getByText(/11 de 11 itens/)).toBeVisible();
    await expect(card.getByRole('button', { name: /ver foto/i })).toHaveCount(5);
  });

  test('sem as 4 fotos de saída não dá pra conferir, e diz qual falta', async ({ page }) => {
    await startFinish(page);
    await doAreas(page);
    await takePhotos(page, 3);
    await expect(page.getByRole('button', { name: 'Conferir', exact: true })).toBeDisabled();
    await expect(page.getByText('Falta: foto do lado direito')).toBeVisible();
  });

  test('área do checklist incompleta não deixa seguir, e diz o que falta', async ({ page }) => {
    await startFinish(page);
    await expect(page.getByRole('heading', { name: 'Interior da frente', exact: true })).toBeVisible();
    await expect(page.getByText(/verifique o painel, os bancos da frente/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Próxima área', exact: true })).toBeDisabled();
    await shoot(page, 'Tirar foto do interior da frente');
    await page.getByRole('checkbox').first().click();
    await expect(page.getByRole('button', { name: 'Próxima área', exact: true })).toBeDisabled();
    await expect(page.getByText('Falta: capas retiradas')).toBeVisible();
  });
});
