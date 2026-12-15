import {
  DEFAULT_KM_PER_DAY,
  addMonths,
  cleanTerms,
  computeDue,
  daysBetween,
  kmPerDayFromHistory,
  matchesTerms,
  urgencyOf,
} from './reminder-logic';

describe('lembretes: quais serviços contam', () => {
  const oleo = ['troca oleo', 'oleo motor', 'filtro oleo'];

  it.each([
    'Troca de óleo',
    'TROCA ÓLEO + FILTRO',
    'Óleo trocado (5W30)',
    'Óleo do motor',
    'Filtro de óleo',
  ])('"%s" conta como troca de óleo', (desc) => {
    expect(matchesTerms(desc, oleo)).toBe(true);
  });

  it.each(['Retentor', 'Troca de vela', 'Óleo de câmbio', ''])(
    '"%s" não conta',
    (desc) => {
      expect(matchesTerms(desc, oleo)).toBe(false);
    },
  );

  it('"de", "do" e acentos não importam no termo', () => {
    expect(matchesTerms('fluido freio DOT4', ['fluido de freio'])).toBe(true);
    expect(
      matchesTerms('Higienização do ar-condicionado', ['higienizacao ar']),
    ).toBe(true);
  });

  it('termo só com palavras vazias não pega tudo', () => {
    expect(matchesTerms('qualquer coisa', ['de do'])).toBe(false);
    expect(cleanTerms(['  de  ', 'Troca  óleo', 'troca oleo', ''])).toEqual([
      'Troca óleo',
    ]);
  });
});

describe('lembretes: datas', () => {
  it('soma meses sem passar do fim do mês', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-06-15', 6)).toBe('2026-12-15');
    expect(addMonths('2026-10-10', 6)).toBe('2027-04-10');
  });

  it('conta dias e classifica', () => {
    expect(daysBetween('2026-12-01', '2026-12-14')).toBe(13);
    expect(urgencyOf('2026-12-14', '2026-12-14')).toBe('overdue');
    expect(urgencyOf('2026-12-30', '2026-12-14')).toBe('soon');
    expect(urgencyOf('2027-02-01', '2026-12-14')).toBe('later');
  });
});

describe('lembretes: média de KM do carro', () => {
  it('usa a primeira e a última visita com KM', () => {
    const perDay = kmPerDayFromHistory([
      { date: '2026-01-01', km: 50000 },
      { date: '2026-04-11', km: 53000 },
      { date: '2026-07-10', km: 56000 },
    ]);
    expect(perDay).toBeCloseTo(6000 / 190, 5);
  });

  it('sem média: uma visita só, KM que voltou, visitas no mesmo mês ou KM absurdo', () => {
    expect(kmPerDayFromHistory([{ date: '2026-01-01', km: 50000 }])).toBeNull();
    expect(
      kmPerDayFromHistory([
        { date: '2026-01-01', km: 50000 },
        { date: '2026-05-01', km: 40000 },
      ]),
    ).toBeNull();
    expect(
      kmPerDayFromHistory([
        { date: '2026-01-01', km: 50000 },
        { date: '2026-01-10', km: 50500 },
      ]),
    ).toBeNull();
    expect(
      kmPerDayFromHistory([
        { date: '2026-01-01', km: 50000 },
        { date: '2026-03-01', km: 950000 },
      ]),
    ).toBeNull();
  });
});

describe('lembretes: quando vence', () => {
  it('só tempo: 6 meses depois do serviço', () => {
    const due = computeDue({
      serviceDate: '2026-06-10',
      serviceKm: null,
      intervalMonths: 6,
      intervalKm: null,
      readings: [],
      today: '2026-12-14',
    });
    expect(due).toMatchObject({
      due_date: '2026-12-10',
      due_by: 'time',
      due_km: null,
      km_source: null,
    });
  });

  it('tempo e KM: vale o que vier primeiro (carro que roda muito vence pelo KM)', () => {
    // 3.000 km por mês (100 km/dia): 10.000 km em 100 dias, antes dos 6 meses.
    const due = computeDue({
      serviceDate: '2026-03-01',
      serviceKm: 80000,
      intervalMonths: 6,
      intervalKm: 10000,
      readings: [
        { date: '2026-01-01', km: 74100 },
        { date: '2026-03-01', km: 80000 },
      ],
      today: '2026-06-01',
    });
    expect(due.due_by).toBe('km');
    expect(due.due_km).toBe(90000);
    expect(due.km_source).toBe('history');
    expect(due.km_due_date).toBe('2026-06-09');
    expect(due.time_due_date).toBe('2026-09-01');
    expect(due.due_date).toBe('2026-06-09');
    expect(due.estimated_km_today).toBe(89200);
  });

  it('carro que roda pouco vence pelo tempo', () => {
    const due = computeDue({
      serviceDate: '2026-03-01',
      serviceKm: 80000,
      intervalMonths: 6,
      intervalKm: 10000,
      readings: [
        { date: '2025-03-01', km: 74000 },
        { date: '2026-03-01', km: 80000 },
      ],
      today: '2026-06-01',
    });
    expect(due.due_by).toBe('time');
    expect(due.due_date).toBe('2026-09-01');
  });

  it('uma visita só: usa a média padrão de 1.000 km por mês e avisa', () => {
    const due = computeDue({
      serviceDate: '2026-01-01',
      serviceKm: 50000,
      intervalMonths: null,
      intervalKm: 5000,
      readings: [],
      today: '2026-03-01',
    });
    expect(due.km_source).toBe('default');
    expect(due.km_per_day).toBeCloseTo(DEFAULT_KM_PER_DAY, 0);
    expect(due.due_by).toBe('km');
    expect(due.due_date).toBe('2026-05-31');
  });

  it('visita depois do serviço (com KM) melhora a estimativa de hoje', () => {
    const due = computeDue({
      serviceDate: '2026-01-01',
      serviceKm: 50000,
      intervalMonths: null,
      intervalKm: 10000,
      readings: [
        { date: '2026-01-01', km: 50000 },
        { date: '2026-05-01', km: 59000 },
      ],
      today: '2026-05-01',
    });
    expect(due.estimated_km_today).toBe(59000);
    expect(due.due_by).toBe('km');
    // faltam 1.000 km a 75 km/dia
    expect(due.due_date).toBe('2026-05-15');
  });

  it('só KM e sem KM anotado no serviço: não dá pra saber', () => {
    const due = computeDue({
      serviceDate: '2026-01-01',
      serviceKm: null,
      intervalMonths: null,
      intervalKm: 5000,
      readings: [],
      today: '2026-03-01',
    });
    expect(due.due_date).toBeNull();
  });
});
