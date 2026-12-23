import 'dotenv/config';

function modeloEhGratuito(modelo) {
  return typeof modelo === 'string' && (modelo === 'openrouter/free' || modelo.endsWith(':free'));
}

const portaBruta = Number(process.env.PORT || 3000);

const modelosBrutos = (process.env.OPENROUTER_MODELS || '')
  .split(',')
  .map((modelo) => modelo.trim())
  .filter(Boolean);

const frontendOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:4200')
  .split(',')
  .map((origem) => origem.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const config = {
  port: Number.isInteger(portaBruta) && portaBruta > 0 ? portaBruta : 3000,
  databaseUrl: process.env.DATABASE_URL || '',
  dbSslDesativado: process.env.DB_SSL === 'false',
  openRouterApiKey: process.env.OPENROUTER_API_KEY || '',
  modelosFacilito: [...new Set(modelosBrutos)].slice(0, 3),
  modelosTemPago: modelosBrutos.some((modelo) => !modeloEhGratuito(modelo)),
  frontendOrigins,
};