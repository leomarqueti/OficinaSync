import { describe, expect, it } from 'vitest';
import { AVATAR_TONES, avatarTone, initials, splitFaces } from '../../frontend/oficinasync-web/src/lib/avatar';
import { crewFaces } from '../../frontend/oficinasync-web/src/lib/internalApi';

describe('iniciais do rosto sem foto', () => {
  it.each([
    ['Antônio Carlos da Silva', 'AS'],
    ['joão', 'J'],
    ['  Maria   de   Souza ', 'MS'],
    ['', '?'],
    [null, '?'],
  ])('"%s" → %s', (name, expected) => expect(initials(name)).toBe(expected));
});

describe('cor das iniciais', () => {
  it('a mesma pessoa sempre cai na mesma cor', () => {
    expect(avatarTone(42)).toBe(avatarTone(42));
    expect(AVATAR_TONES).toContain(avatarTone(7));
  });
});

describe('rostos sobrepostos', () => {
  it('até o limite mostra todos; acima, guarda uma vaga pro "+N"', () => {
    expect(splitFaces([1, 2, 3], 4)).toEqual({ shown: [1, 2, 3], hidden: 0 });
    expect(splitFaces([1, 2, 3, 4, 5, 6], 4)).toEqual({ shown: [1, 2, 3], hidden: 3 });
  });
});

describe('quem está no carro', () => {
  const face = (user_id: number) => ({ user_id, name: `P${user_id}`, avatar_url: null });

  it('responsável primeiro, depois os ajudantes (painel)', () => {
    expect(crewFaces({ responsible: face(1), helpers: [face(2), face(3)] }).map((f) => f.user_id)).toEqual([1, 2, 3]);
  });

  it('na OS usa a lista de participantes e não repete o responsável', () => {
    expect(crewFaces({ responsible: face(1), participants: [face(1), face(2)] }).map((f) => f.user_id)).toEqual([1, 2]);
  });
});
