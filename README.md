# TechFácil

**Celular certo, sem complicação!**

O TechFácil ajuda a comparar smartphones e tablets de acordo com as necessidades de cada pessoa. O usuário escolhe de dois a três aparelhos, pode indicar o que é mais importante no uso diário e recebe uma análise em linguagem simples do **Facilito.AI**.

## Funcionalidades

- Busca de aparelhos no catálogo mantido no PostgreSQL, com consulta por nome.
- Comparação de dois ou três aparelhos, com edição das especificações e seleção da versão de RAM e armazenamento.
- Análise do Facilito.AI com classificação, justificativas, observações e fontes.
- Filtros de uso: jogos, fotos e vídeos, espaço, bateria, tela ou uma análise equilibrada de todas as opções.
- Dicionário de termos técnicos e informações detalhadas dos aparelhos.
- Links para pesquisar aparelhos em lojas como Mercado Livre, Shopee, Amazon e Magazine Luiza. O TechFácil não vende produtos.
- Cadastro, login e gerenciamento de perfil com Supabase Auth.
- Comparações salvas na conta do usuário e links para compartilhar uma análise concluída.
- Página com informações de privacidade e LGPD.

## Como funciona o Facilito.AI

O backend envia as especificações selecionadas ao OpenRouter, que consulta os modelos configurados em `OPENROUTER_MODELS`. A análise considera processador, GPU, RAM, armazenamento, tela, bateria, câmeras e recursos extras disponíveis. Os filtros de uso orientam as prioridades da recomendação.

O Facilito não deve inventar dados que não foram fornecidos nem classificar por preço. Informações ausentes são tratadas como não informadas, não como uma característica negativa. A resposta é validada pelo backend antes de ser devolvida. Comparações recentes também podem ser atendidas pelo cache temporário em memória do backend.

## Tecnologias e arquitetura

- **Frontend:** Angular 20, TypeScript, RxJS e CSS.
- **Backend:** Node.js 20 ou superior, Express 4 e PostgreSQL (`pg`).
- **Autenticação e dados de conta:** Supabase Auth e Supabase JS.
- **Análises de IA:** OpenRouter.
- **Hospedagem configurada no projeto:** Vercel para o frontend e Render para a API em produção.

O backend acessa o catálogo no PostgreSQL. O frontend usa o Supabase para autenticação e operações de conta e comparações salvas. As chaves privadas do OpenRouter e a URL de conexão do banco ficam somente no backend.

## Estrutura do projeto

```text
TechFacil/
├── backend/
│   ├── facilito/       # Rotas, instruções e cache do Facilito.AI
│   ├── routes/         # Rotas do catálogo de celulares
│   ├── services/      # Formatação dos dados dos aparelhos
│   ├── utils/          # Validações compartilhadas
│   ├── config.js       # Variáveis de ambiente
│   ├── db.js           # Pool PostgreSQL
│   ├── server.js       # Aplicação Express
│   └── .env.example    # Exemplo de configuração local
├── public/
│   └── img/projeto/    # Imagens e ícones da interface
├── src/
│   ├── app/
│   │   ├── componentes/
│   │   ├── guards/
│   │   ├── pages/
│   │   └── services/
│   └── environments/   # URLs da API e configuração pública do Supabase
├── angular.json
├── package.json
└── vercel.json
```

## Dados e serviços necessários

### Catálogo de celulares

O catálogo é consultado pelo backend na tabela `celulares` do PostgreSQL; não há um arquivo `public/data/celulares.json` sendo usado pela aplicação. A API lê os campos `id`, `nome`, `imagem`, `versoes`, `processador`, `gpu`, `tela`, `bateria`, `camera`, `recursos_extras` e `faixa_preco`. `versoes` contém as opções de RAM e armazenamento; os detalhes técnicos são formatados pelo backend para o frontend.

O repositório não contém migrações nem a definição completa do schema do banco. Antes de usar a API, configure o banco e cadastre os dados esperados pelas rotas. O arquivo `public/data/data.txt` contém anotações de SQL, não um catálogo carregado automaticamente pelo site.

### Supabase

O frontend usa o Supabase para autenticação, perfil e comparações salvas. O projeto Supabase precisa ter configuradas as tabelas e funções usadas pelo aplicativo, incluindo `perfis`, `comparacoes_salvas`, `obter_comparacao_compartilhada` e `excluir_minha_conta`, com as permissões adequadas. O schema e as políticas do Supabase não são provisionados automaticamente por este repositório.

As configurações de URL e chave **publicável/anon** do Supabase ficam nos arquivos `src/environments/environment.ts` e `src/environments/environment.prod.ts`. Essas configurações são enviadas ao navegador e não devem conter chaves administrativas ou `service_role`.

## Executar localmente

### Pré-requisitos

- Node.js 20 ou superior e npm.
- Um banco PostgreSQL configurado com o catálogo necessário.
- Um projeto Supabase configurado para autenticação, perfil e comparações.
- Uma chave da OpenRouter e pelo menos um modelo gratuito aceito pelo serviço.

### 1. Instalar as dependências do frontend

Na raiz do repositório:

```bash
npm install
```

### 2. Configurar e iniciar o backend

Em um segundo terminal:

```bash
cd backend
npm install
```

Copie `backend/.env.example` para `backend/.env` e preencha as configurações:

```env
PORT=3000
FRONTEND_ORIGIN=http://localhost:4200
DATABASE_URL=sua_url_de_conexao_postgresql
OPENROUTER_API_KEY=sua_chave_openrouter
OPENROUTER_MODELS=modelo-1:free,modelo-2:free
```

`OPENROUTER_MODELS` aceita nomes separados por vírgula, limitados a três modelos gratuitos (`:free` ou `openrouter/free`). O backend usa `DATABASE_URL` para acessar o catálogo e `FRONTEND_ORIGIN` para configurar o CORS; múltiplas origens podem ser separadas por vírgula. Opcionalmente, `DB_SSL=false` desativa SSL para um banco local.

Inicie o backend:

```bash
npm start
```

A API ficará disponível em `http://localhost:3000`. A rota `http://localhost:3000/health` verifica se o servidor está ativo.

### 3. Iniciar o frontend

Na raiz do repositório, execute:

```bash
npm start
```

A aplicação ficará disponível em `http://localhost:4200`. O ambiente de desenvolvimento aponta para a API em `http://localhost:3000/api`. Confirme também que os ambientes Angular apontam para o projeto Supabase correto.

## Endpoints principais

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/health` | Verifica o estado do backend. |
| `GET` | `/api/celulares` | Lista o catálogo. Aceita `busca`, `resumo=1` e `limite` (máximo de 50). |
| `GET` | `/api/celulares/:id` | Busca os detalhes de um aparelho pelo ID. |
| `POST` | `/api/facilito/comparar` | Analisa os aparelhos e os filtros de uso enviados no corpo JSON. |

As rotas da API têm limitação de requisições e o backend aplica CORS com as origens definidas em `FRONTEND_ORIGIN`.

## Build e testes

Na raiz do projeto:

```bash
npm run build
npm test
```

O build de produção usa a configuração Angular padrão. Os testes são executados com Karma e Jasmine.

## Publicação

O projeto contém `vercel.json` para direcionar rotas do frontend ao `index.html`. O ambiente Angular de produção aponta para `https://techfacil.onrender.com/api`; o backend também precisa estar publicado e configurado com acesso ao PostgreSQL, a chave/modelos da OpenRouter e a origem pública do frontend em `FRONTEND_ORIGIN`.

Configure as variáveis privadas no serviço que hospeda o backend, não no frontend. A publicação também depende da configuração externa do Supabase descrita acima. A presença dessas configurações no código não garante, por si só, que os serviços externos estejam ativos ou que o banco esteja provisionado.
