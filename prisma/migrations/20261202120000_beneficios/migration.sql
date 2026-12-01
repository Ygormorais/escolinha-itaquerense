-- CreateTable
CREATE TABLE "Beneficio" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "alunoId" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "modo" TEXT NOT NULL,
    "valor" REAL NOT NULL DEFAULT 0,
    "motivo" TEXT NOT NULL,
    "aprovadoPor" TEXT NOT NULL,
    "inicio" DATETIME NOT NULL,
    "fim" DATETIME,
    "encerradoEm" DATETIME,
    "encerradoMotivo" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Beneficio_alunoId_fkey" FOREIGN KEY ("alunoId") REFERENCES "Aluno" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Beneficio_alunoId_idx" ON "Beneficio"("alunoId");

-- CreateIndex
CREATE INDEX "Beneficio_fim_idx" ON "Beneficio"("fim");


-- Descontos já cadastrados no aluno viram um benefício registrado (valor fixo), para não se perderem
-- quando Aluno.desconto passar a ser recalculado a partir dos benefícios.
INSERT INTO "Beneficio" ("alunoId", "tipo", "modo", "valor", "motivo", "aprovadoPor", "inicio")
SELECT "id", 'outro', 'valor', "desconto", 'Desconto cadastrado antes do controle de bolsas e descontos', 'sistema', COALESCE("dataMatricula", CURRENT_TIMESTAMP)
FROM "Aluno" WHERE "desconto" > 0;
