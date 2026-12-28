// Historical contract presets store aliases. Resolve only known equivalent path
// codes; never grant unrelated paths or map the literary track to the science track.
const legacyPathCodes: Record<string, readonly string[]> = {
  qudurat_general: ['qudrat', 'qudurat'],
  tahsili_science: ['tahsili'],
  nafis_national: ['nafes', 'nafis'],
};

const normalize = (value: string) => value.trim().toLowerCase();

export function isLicensedSchoolPath(path: { id: string; code: string }, allowedPaths?: readonly string[]) {
  if (!allowedPaths?.length) return true; // Unrestricted legacy contract.
  const code = normalize(path.code);
  const id = normalize(path.id);
  return allowedPaths.some(value => {
    const key = normalize(value);
    return key === id || key === code || (Object.hasOwn(legacyPathCodes, key) && legacyPathCodes[key].includes(code));
  });
}
