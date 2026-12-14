import { Role } from './role.enum';
import { avatarUrlOf, canEditAvatar } from './avatar';

const person = (user_id: number, role: Role, tenant_id: number | null = 1) => ({
  user_id,
  role,
  tenant_id,
});

describe('canEditAvatar', () => {
  it('cada um troca a própria foto, qualquer que seja o cargo', () => {
    for (const role of [Role.OWNER, Role.RECEPTIONIST, Role.MECHANIC]) {
      expect(canEditAvatar(person(5, role), { user_id: 5, tenant_id: 1 })).toBe(
        true,
      );
    }
  });

  it('dono e recepção trocam a foto de outro funcionário da mesma oficina', () => {
    expect(
      canEditAvatar(person(1, Role.OWNER), { user_id: 9, tenant_id: 1 }),
    ).toBe(true);
    expect(
      canEditAvatar(person(2, Role.RECEPTIONIST), { user_id: 9, tenant_id: 1 }),
    ).toBe(true);
  });

  it('mecânico não troca a foto de um colega', () => {
    expect(
      canEditAvatar(person(3, Role.MECHANIC), { user_id: 9, tenant_id: 1 }),
    ).toBe(false);
  });

  it('ninguém troca foto de outra oficina, nem o dono', () => {
    expect(
      canEditAvatar(person(1, Role.OWNER, 1), { user_id: 9, tenant_id: 2 }),
    ).toBe(false);
    expect(
      canEditAvatar(person(1, Role.OWNER, null), {
        user_id: 9,
        tenant_id: null,
      }),
    ).toBe(false);
  });
});

describe('avatarUrlOf', () => {
  const minio = {
    getPresignedUrl: jest.fn((n: string) =>
      Promise.resolve(`https://storage/${n}?sig`),
    ),
  };

  it('sem foto devolve null (a tela mostra as iniciais)', async () => {
    expect(await avatarUrlOf(minio, { avatar_object_name: null })).toBeNull();
    expect(await avatarUrlOf(minio, undefined)).toBeNull();
  });

  it('com foto devolve a URL assinada', async () => {
    expect(
      await avatarUrlOf(minio, { avatar_object_name: 'avatars/a.jpg' }),
    ).toBe('https://storage/avatars/a.jpg?sig');
  });

  it('falha ao assinar não derruba a lista: vira null', async () => {
    const broken = {
      getPresignedUrl: jest.fn(() => Promise.reject(new Error('x'))),
    };
    expect(
      await avatarUrlOf(broken, { avatar_object_name: 'avatars/a.jpg' }),
    ).toBeNull();
  });
});
