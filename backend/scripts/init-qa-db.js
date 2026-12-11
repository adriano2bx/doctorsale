// Reset DESTRUTIVO de um banco de QA descartável.
// Fora do fluxo oficial: nenhum script, Compose ou guia do repositório executa este arquivo.
//
// Não há credenciais embutidas nem valores padrão. Todas as validações ocorrem ANTES de qualquer conexão:
// se alguma falhar, o processo sai com código 2 sem abrir socket.
//
// Variáveis obrigatórias (sem padrão):
//   QA_DB_HOST                 127.0.0.1 ou localhost
//   QA_DB_PORT                 porta de 1024 a 65535, exceto 5432 e 18080 (reservadas a outros ambientes)
//   QA_DB_NAME                 doctorsale_qa_<a-z0-9_>, de 1 a 40 caracteres após o prefixo; nunca "doctorsale"
//   QA_DB_ADMIN_USER           usuário administrador do servidor, informado explicitamente
//   QA_DB_ADMIN_PASSWORD_FILE  caminho de arquivo com a senha do administrador (o conteúdo nunca é impresso)
//   QA_DB_CONFIRM              deve ser exatamente DROP:<QA_DB_NAME>@<QA_DB_HOST>:<QA_DB_PORT>
// Opcional:
//   QA_DB_DRY_RUN=1            valida tudo e mostra o plano, sem conectar
//
// Efeito (somente com todas as condições acima): DROP DATABASE <QA_DB_NAME> WITH (FORCE) e CREATE DATABASE
// <QA_DB_NAME>. Não cria papéis, não altera outros bancos e não usa o banco "doctorsale" do stack.

import { readFileSync } from 'node:fs';

const env = process.env;

function refuse(message) {
  console.error(`RECUSADO antes de qualquer conexão: ${message}`);
  process.exit(2);
}

function required(name) {
  const value = (env[name] ?? '').trim();
  if (!value) refuse(`variável obrigatória ausente: ${name}`);
  return value;
}

const host = required('QA_DB_HOST');
if (host !== '127.0.0.1' && host !== 'localhost') refuse('QA_DB_HOST deve ser 127.0.0.1 ou localhost');

const portText = required('QA_DB_PORT');
if (!/^[0-9]+$/.test(portText)) refuse('QA_DB_PORT não é numérica');
const port = Number(portText);
if (port < 1024 || port > 65535) refuse('QA_DB_PORT fora de 1024–65535');
if (port === 5432 || port === 18080) refuse(`porta ${port} reservada (outro banco ou stack principal)`);

const dbName = required('QA_DB_NAME');
if (!/^doctorsale_qa_[a-z0-9_]{1,40}$/.test(dbName)) {
  refuse('QA_DB_NAME deve seguir doctorsale_qa_<a-z0-9_> e nunca ser "doctorsale"');
}

const adminUser = required('QA_DB_ADMIN_USER');
const passwordFile = required('QA_DB_ADMIN_PASSWORD_FILE');

const expectedConfirm = `DROP:${dbName}@${host}:${port}`;
if ((env.QA_DB_CONFIRM ?? '') !== expectedConfirm) {
  refuse(`confirmação ausente ou diferente; QA_DB_CONFIRM deve ser exatamente ${expectedConfirm}`);
}

if (env.QA_DB_DRY_RUN === '1') {
  console.log(`PLANO (sem conexão): DROP DATABASE ${dbName} WITH (FORCE) em ${host}:${port} como ${adminUser}; depois CREATE DATABASE ${dbName}.`);
  process.exit(0);
}

let password;
try {
  password = readFileSync(passwordFile, 'utf8').trim();
} catch {
  refuse('arquivo de senha do administrador não pôde ser lido (conteúdo não exibido)');
}
if (!password) refuse('arquivo de senha do administrador está vazio (conteúdo não exibido)');

const { default: pg } = await import('pg');
const admin = new pg.Client({ host, port, database: 'postgres', user: adminUser, password });

try {
  await admin.connect();
  console.log(`Removendo o banco de QA ${dbName} (único alvo permitido)...`);
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  console.log(`Criando o banco de QA ${dbName}...`);
  await admin.query(`CREATE DATABASE "${dbName}"`);
  console.log(`Banco de QA ${dbName} recriado. Papéis e migrações devem ser refeitos pelo job migrate (dist/migrate.js).`);
  process.exitCode = 0;
} catch (error) {
  console.error(`Falha no reset de QA: ${error.code ?? 'erro sem código'}`);
  process.exitCode = 1;
} finally {
  await admin.end().catch(() => undefined);
}
