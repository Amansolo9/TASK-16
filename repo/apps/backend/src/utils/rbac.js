export function hasAnyRole(userRoles = [], requiredRoles = []) {
  const set = new Set(userRoles);
  return requiredRoles.some((role) => set.has(role));
}
