import { describe, expect, it } from 'vitest';
import {
  formatBRL,
  offerMissing,
  suggestClientText,
  teamSummary,
  urgencyInfo,
  whatsappCareUrl,
} from '../../frontend/oficinasync-web/src/lib/recommendations';

describe('recomendações extras (relatório de cuidado)', () => {
  it('liberar exige preço e explicação; preço zero vale', () => {
    expect(offerMissing(null, 'texto')).toBe('Falta o preço');
    expect(offerMissing(50, '   ')).toBe('Falta explicar em palavras simples');
    expect(offerMissing(0, 'Conferência grátis')).toBeNull();
  });

  it('o texto pro cliente começa da nota do mecânico, mas respeita o que o escritório já escreveu', () => {
    expect(suggestClientText({ title: 'Lâmpada queimada', mechanic_note: 'freio esquerdo', client_text: null })).toBe(
      'Lâmpada queimada: freio esquerdo',
    );
    expect(suggestClientText({ title: 'Lâmpada queimada', mechanic_note: null, client_text: null })).toBe('Lâmpada queimada');
    expect(suggestClientText({ title: 'X', mechanic_note: 'y', client_text: 'Já escrito' })).toBe('Já escrito');
  });

  it('conta o que está parado em quem', () => {
    expect(
      teamSummary([{ status: 'draft' }, { status: 'draft' }, { status: 'offered' }, { status: 'approved' }, { status: 'declined' }]),
    ).toEqual({ waitingOffice: 2, withClient: 1, approved: 1, declined: 1 });
  });

  it('o rótulo do cliente não usa palavras de alarme', () => {
    for (const info of Object.values(urgencyInfo)) {
      expect(info.clientLabel).not.toMatch(/urgente|perigo|risco|imediat/i);
    }
  });

  it('mensagem do WhatsApp: nome, carro, quantidade e que o cliente escolhe', () => {
    const url = whatsappCareUrl({
      phone: '+55 (14) 99795-1011',
      clientName: 'ANTÔNIO silva',
      carName: 'Gol 1.6',
      link: 'https://oficinasync.com.br/servico/abc',
      count: 2,
    });
    expect(url.startsWith('https://wa.me/5514997951011?text=')).toBe(true);
    const text = decodeURIComponent(url.split('text=')[1]);
    expect(text).toContain('Olá, Antônio!');
    expect(text).toContain('seu Gol 1.6');
    expect(text).toContain('2 pontos');
    expect(text).toContain('Você escolhe');
    expect(text).toContain('https://oficinasync.com.br/servico/abc');

    const one = decodeURIComponent(whatsappCareUrl({ phone: null, clientName: null, carName: 'Sem modelo', link: 'x', count: 1 }).split('text=')[1]);
    expect(one).toContain('Olá!');
    expect(one).toContain('seu veículo');
    expect(one).toContain('1 ponto ');
  });

  it('formata reais', () => {
    expect(formatBRL(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
  });
});
