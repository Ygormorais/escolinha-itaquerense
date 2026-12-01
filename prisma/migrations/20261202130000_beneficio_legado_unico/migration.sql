-- No máximo um benefício criado pelo sistema (legado) por aluno: a conferência de descontos pode rodar
-- em paralelo e não pode duplicar o registro.
CREATE UNIQUE INDEX "Beneficio_legado_unico" ON "Beneficio"("alunoId") WHERE "aprovadoPor" = 'sistema';
