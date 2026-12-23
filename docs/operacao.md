# Operação

- **Site:** `npm run publicar`. O endereço e as chaves públicas da nuvem ficam em `.env.production.local`, fora do Git.
- **Banco:** `npx supabase db push --remote --dry-run` para conferir, depois sem `--dry-run`.
- **Rotina de lembretes e limpeza:** `npx supabase functions deploy rotina --remote --no-verify-jwt --use-api`. A função usa os segredos `VAPID_PUBLIC`, `VAPID_PRIVATE_JWK`, `ROTINA_SECRET` e `APP_URL`. O agendamento está em `supabase/nuvem/agenda.sql` e roda uma vez só.
- **Trocar as chaves VAPID** desliga os lembretes de todos: cada pessoa precisa ligar de novo.
- **Backup:** `npm run backup` copia o banco e as fotos para fora do projeto. Contém dados pessoais: não publique. O plano gratuito do Supabase não faz cópia automática. Vídeos ficam de fora porque duram 7 dias.
- **Não rode `supabase config push`** com o `supabase/config.jsonc` daqui: ele é do banco local.
- A confirmação de e-mail está desligada, e "Esqueci a senha" só chega a todos depois de configurar um SMTP no Supabase.
- `npm run build` e `npm run publicar` usam a mesma pasta `out/`. Para a prévia local, refaça o build com as variáveis do `.env.local`.
