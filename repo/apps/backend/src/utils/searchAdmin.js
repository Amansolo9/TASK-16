export function normalizeTerm(value) {
  return String(value || "").trim().toLowerCase();
}

export function validateSynonymPair(sourceTerm, synonymTerm) {
  const source = normalizeTerm(sourceTerm);
  const synonym = normalizeTerm(synonymTerm);

  if (!source || !synonym) {
    return { valid: false, code: "MISSING_FIELDS", message: "sourceTerm and synonymTerm are required" };
  }
  if (source === synonym) {
    return { valid: false, code: "INVALID_SYNONYM_PAIR", message: "sourceTerm and synonymTerm must differ" };
  }

  return { valid: true, source, synonym };
}

export function validateDictionaryTerm(termValue) {
  const term = normalizeTerm(termValue);
  if (!term) {
    return { valid: false, code: "TERM_REQUIRED", message: "term is required" };
  }
  return { valid: true, term };
}
