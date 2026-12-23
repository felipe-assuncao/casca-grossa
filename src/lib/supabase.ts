import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_KEY!,
);

type Result<T> = { data: T | null; error: { message: string; code?: string } | null };

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  user_already_exists: "Já existe uma conta com esse e-mail. Use a opção Entrar.",
  email_exists: "Já existe uma conta com esse e-mail. Use a opção Entrar.",
  weak_password: "Escolha uma senha mais forte, com pelo menos 8 caracteres.",
  email_not_confirmed: "Confirme seu e-mail pelo link que enviamos e tente de novo.",
  email_address_invalid: "Esse e-mail não parece válido.",
  validation_failed: "Confira os dados e tente de novo.",
  over_email_send_rate_limit: "Muitos e-mails seguidos. Espere alguns minutos.",
  over_request_rate_limit: "Muitas tentativas. Espere um pouco.",
  same_password: "A senha nova precisa ser diferente da atual.",
};

/** As funções do banco já respondem em português (P0001); o resto é traduzido aqui. */
export function friendly(error: unknown): string {
  const e = error as { message?: string; code?: string };
  if (e?.code === "P0001" && e.message) return e.message;
  if (e?.code && AUTH_MESSAGES[e.code]) return AUTH_MESSAGES[e.code];
  if (/fetch|network|load failed/i.test(e?.message ?? "")) return "Sem conexão. Confira a internet e tente de novo.";
  if (e instanceof UserError) return e.message;
  return "Não deu certo. Tente de novo.";
}

export class UserError extends Error {}

/** Executa uma consulta e lança o erro, para usar com SWR e try/catch. */
export async function must<T>(query: PromiseLike<Result<T>>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export const rpc = <T = unknown>(name: string, args?: Record<string, unknown>) =>
  must<T>(supabase.rpc(name, args) as unknown as PromiseLike<Result<T>>);
