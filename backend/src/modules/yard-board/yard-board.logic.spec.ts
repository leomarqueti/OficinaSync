import { readFileSync } from 'fs';
import { join } from 'path';
import { SectionType } from '../sections/typeSection.enum';
import { Status } from '../serviceOrder/status.enum';
import {
  BOARD_TOKEN_PATTERN,
  compareCards,
  PAIR_ALPHABET,
  hashBoardToken,
  newBoardToken,
  newPairCode,
  normalizePairCode,
  shouldTouch,
  stageOf,
} from './yard-board.logic';

describe('painel do pátio — etapa de cada carro', () => {
  it('carro que só chegou (relato e check-in) está aguardando', () => {
    expect(stageOf(Status.OPEN, [])).toBe('waiting');
    expect(
      stageOf(Status.OPEN, [SectionType.INTAKE, SectionType.CHECKIN]),
    ).toBe('waiting');
  });

  it('diagnóstico ou leitura OBD = em diagnóstico', () => {
    expect(
      stageOf(Status.OPEN, [SectionType.CHECKIN, SectionType.DIAGNOSIS]),
    ).toBe('diagnosis');
    expect(stageOf(Status.OPEN, [SectionType.OBD_SCAN])).toBe('diagnosis');
  });

  it('vale a etapa mais adiantada, não a última criada', () => {
    expect(
      stageOf(Status.OPEN, [SectionType.REPAIR, SectionType.DIAGNOSIS]),
    ).toBe('repair');
    expect(stageOf(Status.IN_PROGRESS, [SectionType.PREVENTIVE])).toBe(
      'repair',
    );
    expect(stageOf(Status.OPEN, [SectionType.FINAL, SectionType.REPAIR])).toBe(
      'final_check',
    );
  });

  it('OS finalizada = pronto, seja qual for a última etapa', () => {
    expect(stageOf(Status.DONE, [SectionType.DIAGNOSIS])).toBe('ready');
  });

  it('pronto vem primeiro; na mesma etapa, quem chegou antes vem antes', () => {
    const d = (iso: string) => new Date(iso);
    const cards = [
      { stage: 'waiting' as const, entered_at: d('2026-12-14T10:00:00Z') },
      { stage: 'repair' as const, entered_at: d('2026-12-14T12:00:00Z') },
      { stage: 'repair' as const, entered_at: d('2026-12-14T09:00:00Z') },
      { stage: 'ready' as const, entered_at: d('2026-12-14T11:00:00Z') },
    ];
    const sorted = [...cards].sort(compareCards);
    expect(
      sorted.map((c) => `${c.stage}@${c.entered_at.getUTCHours()}`),
    ).toEqual(['ready@11', 'repair@9', 'repair@12', 'waiting@10']);
  });
});

describe('painel do pátio — link da TV', () => {
  it('token novo é aleatório, 64 hex, e só o hash vai pro banco', () => {
    const a = newBoardToken();
    const b = newBoardToken();
    expect(a).toMatch(BOARD_TOKEN_PATTERN);
    expect(a).not.toBe(b);
    expect(hashBoardToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashBoardToken(a)).not.toBe(a);
    expect(hashBoardToken(a)).toBe(hashBoardToken(a));
  });

  it('código da TV: 6 caracteres sem letras que confundem de longe', () => {
    for (let i = 0; i < 200; i++) {
      const code = newPairCode();
      expect(code).toHaveLength(6);
      expect([...code].every((ch) => PAIR_ALPHABET.includes(ch))).toBe(true);
      expect(code).not.toMatch(/[IL0O1]/);
    }
  });

  it('código digitado com minúscula, espaço ou traço vale; lixo não', () => {
    expect(normalizePairCode('k7m-4qx ')).toBe('K7M4QX');
    expect(normalizePairCode('K7M 4QX')).toBe('K7M4QX');
    expect(normalizePairCode('K7M4Q')).toBeNull();
    expect(normalizePairCode('K7M4Q0')).toBeNull(); // zero não existe no código
    expect(normalizePairCode("' OR 1")).toBeNull();
    expect(normalizePairCode(undefined)).toBeNull();
  });

  it('"visto por último" é gravado no máximo uma vez por minuto', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    expect(shouldTouch(null, now)).toBe(true);
    expect(shouldTouch(new Date('2026-12-14T11:59:30Z'), now)).toBe(false);
    expect(shouldTouch(new Date('2026-12-14T11:59:00Z'), now)).toBe(true);
  });
});

describe('painel do pátio não pode vazar nada do cliente nem do escritório', () => {
  // a TV fica onde o cliente vê: nada de dado pessoal do cliente, valor, comissão ou anotação
  const FORBIDDEN =
    /\.client\b|client_complaint|internal_notes|share_percent|\.task\b|ServiceOrderParts|ServiceOrderServices|unit_price|public_token|\.phone\b|\.cpf\b|\.email\b/;

  it('yard-board.service.ts não lê esses campos', () => {
    const src = readFileSync(join(__dirname, 'yard-board.service.ts'), 'utf8');
    expect(src).not.toMatch(FORBIDDEN);
  });
});
