import { SectionType } from '../sections/typeSection.enum';
import { Status } from '../serviceOrder/status.enum';
import {
  compareCards,
  isStale,
  nextStepOf,
  stageOf,
} from './office-board.logic';

const at = (h: number) => new Date(Date.UTC(2026, 11, 15, h));
const base = {
  status: Status.OPEN,
  pre_open: false,
  created_at: at(8),
  finished_at: null,
  sections: [] as { type: string; created_at: Date }[],
};

describe('Oficina agora: etapa de cada carro', () => {
  it('sem etapa de trabalho = aguardando, desde a entrada', () => {
    const r = stageOf({
      ...base,
      sections: [{ type: SectionType.CHECKIN, created_at: at(9) }],
    });
    expect(r).toEqual({ stage: 'waiting', since: at(8) });
  });

  it('pega a etapa mais adiantada e quando ela começou', () => {
    const r = stageOf({
      ...base,
      status: Status.IN_PROGRESS,
      sections: [
        { type: SectionType.DIAGNOSIS, created_at: at(9) },
        { type: SectionType.REPAIR, created_at: at(12) },
        { type: SectionType.PREVENTIVE, created_at: at(11) },
      ],
    });
    expect(r).toEqual({ stage: 'repair', since: at(11) });
  });

  it('pré-OS é "anotado" e finalizada é "pronto" desde o fim', () => {
    expect(stageOf({ ...base, pre_open: true }).stage).toBe('noted');
    expect(
      stageOf({ ...base, status: Status.DONE, finished_at: at(17) }),
    ).toEqual({
      stage: 'ready',
      since: at(17),
    });
  });

  it('diz de quem é a vez', () => {
    const ok = { is_complete: true, unpriced_items: 0, has_items: true };
    expect(nextStepOf({ ...ok, stage: 'noted' }).who).toBe('mechanic');
    expect(nextStepOf({ ...ok, stage: 'repair', is_complete: false }).who).toBe(
      'office',
    );
    expect(nextStepOf({ ...ok, stage: 'repair', unpriced_items: 2 }).who).toBe(
      'office',
    );
    expect(
      nextStepOf({ ...ok, stage: 'final_check', has_items: false }).who,
    ).toBe('office');
    expect(nextStepOf({ ...ok, stage: 'ready' }).who).toBe('client');
    expect(nextStepOf({ ...ok, stage: 'diagnosis' })).toEqual({
      who: 'mechanic',
      text: 'O mecânico está descobrindo o defeito.',
    });
  });

  it('destaca carro parado mais de um dia, nunca o pronto', () => {
    const now = at(8 + 25);
    expect(isStale('repair', at(8), now)).toBe(true);
    expect(isStale('repair', at(10), now)).toBe(false);
    expect(isStale('ready', at(0), now)).toBe(false);
  });

  it('ordena pronto primeiro e, na mesma etapa, quem chegou antes', () => {
    const cards = [
      { stage: 'waiting' as const, entered_at: at(8) },
      { stage: 'ready' as const, entered_at: at(10) },
      { stage: 'repair' as const, entered_at: at(11) },
      { stage: 'repair' as const, entered_at: at(9) },
    ].sort(compareCards);
    expect(
      cards.map((c) => `${c.stage}@${c.entered_at.getUTCHours()}`),
    ).toEqual(['ready@10', 'repair@9', 'repair@11', 'waiting@8']);
  });
});
