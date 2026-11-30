-- CI-only fixture for migration 0021. Adds the legacy registry and its
-- parameter catalog to the disposable schema produced by migrations 0010–0020.

ALTER TABLE sofia.users
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';

INSERT INTO sofia.users (name, role) VALUES ('Mesh Wave', 'admin');
INSERT INTO sofia."taskStatuses" (name) VALUES ('DONE'), ('FAIL')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE sofia."taskPriorities" (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(64) NOT NULL UNIQUE,
  level integer NOT NULL,
  description text,
  "createdAt" timestamp NOT NULL DEFAULT now()
);
INSERT INTO sofia."taskPriorities" (name, level) VALUES ('Média', 20);

ALTER TABLE sofia.tasks
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS "priorityId" integer,
  ADD COLUMN IF NOT EXISTS "agentPinned" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "creatorType" varchar(16) NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS "missionKey" varchar(64),
  ADD COLUMN IF NOT EXISTS "githubPath" varchar(512),
  ADD COLUMN IF NOT EXISTS "githubSha" varchar(128),
  ADD COLUMN IF NOT EXISTS "githubSyncStatus" varchar(32) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS "githubSyncError" text,
  ADD COLUMN IF NOT EXISTS "githubSyncedAt" timestamp,
  ADD COLUMN IF NOT EXISTS "ownerUserId" integer,
  ADD COLUMN IF NOT EXISTS "dueDate" timestamp,
  ADD COLUMN IF NOT EXISTS "completedAt" timestamp,
  ADD COLUMN IF NOT EXISTS "createdAt" timestamp NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS "creditsUsed" integer,
  ADD COLUMN IF NOT EXISTS "lastSyncedAt" timestamp;

UPDATE sofia.tasks
SET "priorityId" = (SELECT id FROM sofia."taskPriorities" WHERE name = 'Média')
WHERE "priorityId" IS NULL;
ALTER TABLE sofia.tasks ALTER COLUMN "priorityId" SET NOT NULL;
ALTER TABLE sofia.tasks ALTER COLUMN "priorityId" SET DEFAULT 1;
ALTER TABLE sofia.tasks
  ADD CONSTRAINT tasks_priorityId_fkey
  FOREIGN KEY ("priorityId") REFERENCES sofia."taskPriorities"(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX tasks_missionKey_unique ON sofia.tasks ("missionKey");

INSERT INTO sofia.tasks (
  "createdBy", title, description, "statusId", "priorityId",
  "creatorType", "missionKey", "createdAt", "updatedAt"
)
SELECT
  id, 'Restaurar interação real entre operador e Sofia no painel de mensagens',
  '[ESTRATÉGICA] Corrigir o SofiaControlPanel para que mensagens enviadas pelo operador sejam persistidas, encaminhadas ao serviço de IA, respondidas pela Sofia e exibidas na interface web.',
  (SELECT id FROM sofia."taskStatuses" WHERE name = 'DONE'),
  (SELECT id FROM sofia."taskPriorities" WHERE name = 'Média'),
  'user', 'SCP-TASK-000021', now(), now()
FROM sofia.users WHERE name = 'Mesh Wave' AND "role" = 'admin' LIMIT 1;

CREATE TABLE sofia."governanceMissions" (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "missionKey" varchar(64) NOT NULL UNIQUE,
  title varchar(255) NOT NULL,
  status varchar(32) NOT NULL,
  description text,
  "canonicalPath" varchar(512) NOT NULL,
  "legacyPath" varchar(512),
  "artifactCount" integer NOT NULL DEFAULT 0,
  "createdAt" timestamp NOT NULL DEFAULT now(),
  "updatedAt" timestamp NOT NULL DEFAULT now()
);

INSERT INTO sofia."governanceMissions"
  ("missionKey", title, status, description, "canonicalPath", "legacyPath", "artifactCount")
SELECT
  'MISSION_' || lpad(n::text, 4, '0'),
  CASE WHEN n = 21 THEN 'MW-Ex Proprietária Funcional e Autônoma'
       ELSE 'Governance mission ' || n END,
  CASE WHEN n % 4 = 0 THEN 'DONE'
       WHEN n % 4 = 1 THEN 'PROGRESS'
       WHEN n % 4 = 2 THEN 'STAGED'
       ELSE 'PAUSED' END,
  'Legacy governance mission fixture ' || n,
  'governance/missions/' || lpad(n::text, 4, '0') || '/',
  'MISSION_' || lpad(n::text, 4, '0') || '.md',
  n % 8
FROM generate_series(1, 34) AS n;

CREATE TABLE sofia."missionParameters" (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "missionKey" varchar(64) NOT NULL,
  "parameterKey" varchar(128) NOT NULL,
  label text NOT NULL,
  description text NOT NULL,
  "valueType" varchar(32) NOT NULL,
  validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  "isRequired" boolean NOT NULL DEFAULT false,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT missionParameters_missionKey_fkey
    FOREIGN KEY ("missionKey") REFERENCES sofia."governanceMissions"("missionKey")
);
CREATE UNIQUE INDEX "missionParameters_missionKey_parameterKey_key"
  ON sofia."missionParameters" ("missionKey", "parameterKey");
CREATE INDEX "mission_parameters_lookup_idx"
  ON sofia."missionParameters" ("missionKey", "isActive", "sortOrder");

CREATE TABLE sofia."missionParameterOptions" (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "parameterId" integer NOT NULL REFERENCES sofia."missionParameters"(id) ON DELETE CASCADE,
  value text NOT NULL,
  label text NOT NULL,
  description text NOT NULL,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "mission_parameter_options_lookup_idx"
  ON sofia."missionParameterOptions" ("parameterId", "isActive", "sortOrder");
CREATE UNIQUE INDEX "missionParameterOptions_parameterId_value_key"
  ON sofia."missionParameterOptions" ("parameterId", value);

INSERT INTO sofia."missionParameters"
  ("missionKey", "parameterKey", label, description, "valueType", validation, "isRequired", "sortOrder")
VALUES
  ('MISSION_0021', 'side', 'Lado da ordem', 'Compra ou venda de MWN.', 'enum', '{"allowed":["BUY","SELL"]}', true, 10),
  ('MISSION_0021', 'allow_partial', 'Execução parcial', 'Permite fills parciais.', 'boolean', '{}', true, 20);

INSERT INTO sofia."missionParameterOptions" ("parameterId", value, label, description, "sortOrder")
SELECT id, 'BUY', 'Compra', 'Ordem de compra.', 10
FROM sofia."missionParameters" WHERE "missionKey" = 'MISSION_0021' AND "parameterKey" = 'side';
