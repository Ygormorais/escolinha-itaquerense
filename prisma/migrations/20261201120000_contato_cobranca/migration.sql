-- CreateTable
CREATE TABLE "ContatoCobranca" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "alunoId" INTEGER NOT NULL,
    "canal" TEXT NOT NULL DEFAULT 'whatsapp',
    "resultado" TEXT NOT NULL,
    "etapa" TEXT,
    "observacao" TEXT,
    "proximoContatoEm" DATETIME,
    "criadoPor" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContatoCobranca_alunoId_fkey" FOREIGN KEY ("alunoId") REFERENCES "Aluno" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ContatoCobranca_alunoId_createdAt_idx" ON "ContatoCobranca"("alunoId", "createdAt");

-- CreateIndex
CREATE INDEX "ContatoCobranca_proximoContatoEm_idx" ON "ContatoCobranca"("proximoContatoEm");

