import { describe, expect, it } from 'vitest';
import {
  applyPreOrder,
  emptyGuidedState,
  stepsFor,
  type OpenOrderMatch,
} from '../../frontend/oficinasync-web/src/lib/guidedOpen';
import { emptySubmitProgress, submitGuidedOpen, type SubmitDeps } from '../../frontend/oficinasync-web/src/lib/guidedSubmit';
import {
  buildJoinPayload,
  buildPreOpenPayload,
  emptyOfficeForm,
  officeMissing,
  officeView,
  splitOpenOrders,
  timeLabel,
} from '../../frontend/oficinasync-web/src/lib/preOpen';

const order = (over: Partial<OpenOrderMatch> = {}): OpenOrderMatch => ({
  service_order_id: 31,
  pre_open: true,
  status: 'OPEN',
  created_at: '2026-12-14T17:00:00Z',
  client_complaint: 'Barulho na suspensão',
  mileage_in: null,
  has_checkin: false,
  opened_by: { user_id: 1, name: 'Ana Recepção', role: 'receptionist' },
  client: { client_id: 9, name: 'João', phone: '+5511999998888' },
  car: { car_id: 4, plate: 'ABC1D23', brand: 'Ford', model: 'Fiesta', year: null, fuel_type: null, color: null, chassis: null },
  ...over,
});

describe('pré-OS: escritório', () => {
  it('separa a anotação do escritório da OS já aberta', () => {
    const a = order();
    const b = order({ service_order_id: 32, pre_open: false });
    expect(splitOpenOrders([b, a])).toEqual({ preOrder: a, active: b });
    expect(officeView([])).toEqual({ kind: 'new' });
    expect(officeView([b])).toEqual({ kind: 'join', order: b });
    expect(officeView([b, a]).kind).toBe('noted');
  });

  it('só a placa é obrigatória', () => {
    const f = { ...emptyOfficeForm(), plate: 'abc-1234' };
    expect(officeMissing(f, null)).toEqual([]);
    expect(officeMissing({ ...f, plate: 'AB12' }, null)).toContain('placa válida');
    expect(officeMissing({ ...f, phone: '+55119' }, null)).toContain('telefone completo');
    expect(buildPreOpenPayload(f, null)).toEqual({ plate: 'ABC1234' });
  });

  it('placa repetida em dois carros: escolhe qual antes de salvar', () => {
    const m = [{ car_id: 1 }, { car_id: 2 }] as never;
    const f = { ...emptyOfficeForm(), plate: 'ABC1D23' };
    expect(officeMissing(f, m)).toContain('escolher qual carro');
    expect(officeMissing({ ...f, carId: 2 }, m)).toEqual([]);
  });

  it('monta a anotação com cliente novo, modelo e pedido', () => {
    const f = { ...emptyOfficeForm(), plate: 'abc1d23', name: ' João ', phone: '+5511999998888', model: 'Fiesta', request: 'Revisão' };
    expect(buildPreOpenPayload(f, [{ car_id: 4 }] as never)).toEqual({
      plate: 'ABC1D23',
      car_id: 4,
      model: 'Fiesta',
      client_name: 'João',
      client_phone: '+5511999998888',
      client_request: 'Revisão',
    });
  });

  it('juntar com a OS do mecânico não troca o cliente que já está nela', () => {
    const f = { ...emptyOfficeForm(), plate: 'ABC1D23', name: 'Outro', request: 'Trocar óleo também' };
    expect(buildJoinPayload(f, order({ pre_open: false }))).toEqual({ client_request: 'Trocar óleo também' });
    const sem = order({ pre_open: false, client: null, car: { ...order().car, model: null } });
    expect(buildJoinPayload({ ...f, model: 'Fiesta' }, sem)).toEqual({
      client: { name: 'Outro' },
      car: { model: 'Fiesta' },
      client_request: 'Trocar óleo também',
    });
    expect(buildJoinPayload(emptyOfficeForm(), order({ pre_open: false }))).toBeNull();
  });

  it('mostra quando foi anotado', () => {
    const now = new Date('2026-12-14T20:00:00');
    expect(timeLabel('2026-12-14T08:05:00', now)).toMatch(/^hoje às 08:05$/);
    expect(timeLabel('2026-12-13T08:05:00', now)).toMatch(/^ontem às/);
    expect(timeLabel('lixo', now)).toBe('');
  });
});

describe('pré-OS: mecânico completa', () => {
  it('cartão do escritório pula a pergunta do cliente e traz o pedido como relato', () => {
    const s = applyPreOrder(emptyGuidedState(), order());
    expect(s.preOrder?.service_order_id).toBe(31);
    expect(s.defect).toBe('Barulho na suspensão');
    expect(stepsFor(s)).not.toContain('client');
    expect(stepsFor(s)).toContain('km');
    expect(stepsFor(s)).toContain('photos');
  });

  it('completa a MESMA OS: nunca abre outra nem cria cliente', async () => {
    const calls: string[] = [];
    const deps: SubmitDeps = {
      json: async (method, path) => {
        calls.push(`${method} ${path}`);
        return path === '/sections' ? { section_id: 70 } : {};
      },
      upload: async () => {},
    };
    const s = { ...applyPreOrder(emptyGuidedState(), order()), km: '80000', photos: { front: true, rear: true, left: true, right: true } };
    const png = () => new File([new Uint8Array([1])], 'f', { type: 'image/png' });
    const r = await submitGuidedOpen(
      s,
      { photos: { front: png(), rear: png(), left: png(), right: png() }, extraPhotos: [], audio: null, video: null },
      emptySubmitProgress(),
      deps,
    );
    expect(r.orderId).toBe(31);
    expect(calls).toContain('PATCH /service_orders/31/complete-opening');
    expect(calls).not.toContain('POST /service_orders');
    expect(calls).not.toContain('POST /clients');
  });
});
