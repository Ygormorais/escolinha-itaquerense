import { describe, expect, it } from "vitest"
import { can, roleLabel, ROLES } from "@/lib/auth"
import { canAccessStaffPath, staffRoleLabel } from "@/lib/permissions"

describe("permissions", () => {
  describe("can()", () => {
    it("admin can do anything", () => {
      expect(can("admin")).toBe(true)
      expect(can("admin", "secretaria")).toBe(true)
      expect(can("admin", "tecnico")).toBe(true)
    })

    it("secretaria can do secretaria-level actions", () => {
      expect(can("secretaria", "secretaria")).toBe(true)
      expect(can("secretaria", "tecnico")).toBe(false)
    })

    it("tecnico can only do tecnico-level actions", () => {
      expect(can("tecnico", "tecnico")).toBe(true)
      expect(can("tecnico", "secretaria")).toBe(false)
    })

    it("undefined role returns false", () => {
      expect(can(undefined)).toBe(false)
      expect(can(undefined, "admin")).toBe(false)
    })

    it("empty allowed roles defaults to deny for non-admin", () => {
      expect(can("tecnico")).toBe(false)
    })
  })

  describe("roleLabel()", () => {
    it("returns label for known roles", () => {
      expect(roleLabel("admin")).toBe("Administrador")
      expect(roleLabel("secretaria")).toBe("Secretaria")
      expect(roleLabel("tecnico")).toBe("Técnico")
    })

    it("returns the role itself for unknown roles", () => {
      expect(roleLabel("unknown")).toBe("unknown")
    })
  })

  describe("ROLES", () => {
    it("has all three roles", () => {
      const values = ROLES.map((r) => r.value)
      expect(values).toContain("admin")
      expect(values).toContain("secretaria")
      expect(values).toContain("tecnico")
    })
  })
})

describe("canAccessStaffPath", () => {
  it("permite todas as áreas ao administrador", () => {
    expect(canAccessStaffPath("/custos", "admin")).toBe(true)
    expect(canAccessStaffPath("/tecnico/saude", "admin")).toBe(true)
  })

  it("bloqueia áreas financeiras para técnico", () => {
    expect(canAccessStaffPath("/caixa/extrato", "tecnico")).toBe(false)
    expect(canAccessStaffPath("/pagamentos", "tecnico")).toBe(false)
    expect(canAccessStaffPath("/frequencia", "tecnico")).toBe(true)
    expect(canAccessStaffPath("/relatorio", "tecnico")).toBe(false)
    expect(canAccessStaffPath("/relatorio/alunos", "tecnico")).toBe(false)
    expect(canAccessStaffPath("/relatorio/frequencia", "tecnico")).toBe(true)
  })

  it("pesquisa de satisfação: admin e secretaria acessam; técnico não", () => {
    expect(canAccessStaffPath("/configuracoes/satisfacao", "admin")).toBe(true)
    expect(canAccessStaffPath("/configuracoes/satisfacao", "secretaria")).toBe(true)
    expect(canAccessStaffPath("/configuracoes/satisfacao", "tecnico")).toBe(false)
  })

  it("bloqueia caixa, custos e saúde para secretaria", () => {
    expect(canAccessStaffPath("/caixa", "secretaria")).toBe(false)
    expect(canAccessStaffPath("/custos/recorrentes", "secretaria")).toBe(false)
    expect(canAccessStaffPath("/tecnico/saude", "secretaria")).toBe(false)
    expect(canAccessStaffPath("/pagamentos", "secretaria")).toBe(true)
    // Bolsas e descontos são dinheiro que o clube deixa de receber: só o administrador concede.
    expect(canAccessStaffPath("/pagamentos/beneficios", "secretaria")).toBe(false)
    expect(canAccessStaffPath("/pagamentos/beneficios", "admin")).toBe(true)
    expect(canAccessStaffPath("/pagamentos/cobranca", "secretaria")).toBe(true)
    expect(canAccessStaffPath("/desenvolvimento", "secretaria")).toBe(false)
    expect(canAccessStaffPath("/desenvolvimento", "tecnico")).toBe(true)
  })

  it("não confunde prefixos de rotas semelhantes", () => {
    expect(canAccessStaffPath("/caixa-forte", "secretaria")).toBe(true)
  })
})

describe("staffRoleLabel", () => {
  it("identifica o perfil exibido no portal", () => {
    expect(staffRoleLabel("admin")).toBe("Administrador")
    expect(staffRoleLabel("secretaria")).toBe("Secretaria")
    expect(staffRoleLabel("tecnico")).toBe("Técnico")
  })
})
