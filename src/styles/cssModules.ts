// BEM-style CSS module class naming matching dojo-platform/packages/platform/ui-style.
const MODULE_FILE = /([^/\\]+)\.module\.(?:sass|scss|css)(?:\?.*)?$/

export const blockOf = (filename: string): string => {
  const base = MODULE_FILE.exec(filename)?.[1] ?? ""
  return base
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .replace(/[_\s]+/g, "-")
    .toLowerCase()
}

export const scopedName = (local: string, filename: string): string => {
  const block = blockOf(filename)
  if (local === "root") return block
  if (/^root(?:__|--)/.test(local)) return block + local.slice("root".length)
  return `${block}__${local}`
}

const camel = (name: string): string =>
  name.replace(/[-_]+([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())

export const classKey = (local: string): string =>
  camel(local.replace(/^root__/, ""))

export const cssModules = {
  localsConvention: (local: string) => classKey(local),
  generateScopedName: scopedName,
}

export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(" ")
