import { isOffice } from '../internal/internal-access';
import { Role } from './role.enum';

/** O que se precisa saber de uma pessoa pra decidir quem troca a foto de quem. */
export type AvatarActor = {
  user_id: number;
  role: Role;
  tenant_id: number | null;
};
export type AvatarTarget = { user_id: number; tenant_id: number | null };

/**
 * Cada um troca a própria foto; o escritório (dono e recepção) troca a de qualquer
 * funcionário da MESMA oficina. Ninguém mexe na foto de outra oficina.
 */
export function canEditAvatar(
  actor: AvatarActor,
  target: AvatarTarget,
): boolean {
  if (actor.tenant_id === null || actor.tenant_id !== target.tenant_id)
    return false;
  return actor.user_id === target.user_id || isOffice(actor.role);
}

/** Quem tem algo que assina URL de leitura (o MinioService). */
export type Presigner = {
  getPresignedUrl(objectName: string): Promise<string>;
};

/** URL temporária da foto, ou null quando a pessoa ainda não tem foto (a tela mostra as iniciais). */
export async function avatarUrlOf(
  minio: Presigner,
  user: { avatar_object_name?: string | null } | null | undefined,
): Promise<string | null> {
  const name = user?.avatar_object_name;
  if (!name) return null;
  return minio.getPresignedUrl(name).catch(() => null);
}
