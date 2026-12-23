// Para trocar o nome do app, mude só aqui.
export const APP_NAME = "Casca Grossa";
export const GOOGLE_LOGIN = process.env.NEXT_PUBLIC_GOOGLE_LOGIN === "1";
// Só existe em desenvolvimento (.env.development): libera os botões de conta de teste.
export const DEMO_PASSWORD = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_DEMO_PASSWORD : undefined;
