-- CreateTable
CREATE TABLE "AcordoPagamento" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "alunoId" INTEGER NOT NULL,
    "total" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ativo',
    "observacao" TEXT,
    "criadoPor" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladoEm" DATETIME,
    CONSTRAINT "AcordoPagamento_alunoId_fkey" FOREIGN KEY ("alunoId") REFERENCES "Aluno" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AcordoItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "acordoId" INTEGER NOT NULL,
    "pagamentoId" INTEGER NOT NULL,
    "restanteNoAcordo" REAL NOT NULL,
    CONSTRAINT "AcordoItem_acordoId_fkey" FOREIGN KEY ("acordoId") REFERENCES "AcordoPagamento" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AcordoItem_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "Pagamento" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ParcelaAcordo" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "acordoId" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "vencimento" DATETIME NOT NULL,
    "valor" REAL NOT NULL,
    CONSTRAINT "ParcelaAcordo_acordoId_fkey" FOREIGN KEY ("acordoId") REFERENCES "AcordoPagamento" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AcordoPagamento_alunoId_status_idx" ON "AcordoPagamento"("alunoId", "status");

-- CreateIndex
CREATE INDEX "AcordoItem_pagamentoId_idx" ON "AcordoItem"("pagamentoId");

-- CreateIndex
CREATE UNIQUE INDEX "AcordoItem_acordoId_pagamentoId_key" ON "AcordoItem"("acordoId", "pagamentoId");

-- CreateIndex
CREATE UNIQUE INDEX "ParcelaAcordo_acordoId_numero_key" ON "ParcelaAcordo"("acordoId", "numero");

