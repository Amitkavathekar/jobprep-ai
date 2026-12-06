const GENERIC_ROLE_NAMES = new Set([
  "",
  "target role",
  "target role application",
  "general role",
  "job role",
  "role",
  "position",
  "n/a",
  "na",
  "untitled",
  "resume",
]);

export function isGenericRoleName(value?: string | null): boolean {
  if (!value || typeof value !== "string") return true;
  return GENERIC_ROLE_NAMES.has(value.trim().toLowerCase());
}

/**
 * Deterministically extracts a clean job title (and optional company) from raw JD text.
 */
export function extractJobTitleFromJd(jdText?: string | null): {
  jobTitle: string;
  company: string;
} {
  const trimmed = typeof jdText === "string" ? jdText.trim() : "";
  if (!trimmed) {
    return { jobTitle: "", company: "" };
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-*▪▫‣●◦>\s]+/, "").trim())
    .filter(Boolean);

  let jobTitle = "";
  let company = "";

  const boilerplateRegex =
    /^(?:job\s*description|about\s+(?:the\s+)?(?:role|company|us|team)|overview|summary|responsibilities|requirements|qualifications|skills|experience\s*:|location\s*:|salary\s*:|compensation\s*:|job\s*type\s*:|work\s*mode\s*:)$/i;

  for (const line of lines.slice(0, 10)) {
    const labelMatch = line.match(
      /^(?:job\s*title|role\s*title|position\s*title|role|position|designation|opening\s*for)\s*[:\-–]\s*(.+)$/i
    );
    if (labelMatch && !jobTitle) {
      const candidate = labelMatch[1].trim();
      if (candidate && !isGenericRoleName(candidate)) {
        jobTitle = candidate.slice(0, 80);
      }
    }

    const companyLabelMatch = line.match(
      /^(?:company(?:\s*name)?|organization|employer)\s*[:\-–]\s*(.+)$/i
    );
    if (companyLabelMatch && !company) {
      company = companyLabelMatch[1].trim().slice(0, 60);
    }

    const atMatch = line.match(
      /^(.{3,70}?)\s+(?:at|@|\||–|—|-)\s+([A-Z][A-Za-z0-9&.,'()\s]{1,50})$/
    );
    if (atMatch && !jobTitle) {
      const candidateTitle = atMatch[1]
        .replace(/^(?:job\s*title|role|position|title)\s*[:\-]\s*/i, "")
        .trim();
      if (
        candidateTitle &&
        !boilerplateRegex.test(candidateTitle) &&
        !isGenericRoleName(candidateTitle)
      ) {
        jobTitle = candidateTitle.slice(0, 80);
        if (!company) company = atMatch[2].trim().slice(0, 60);
        break;
      }
    }
  }

  if (!jobTitle) {
    const sentenceMatch = trimmed.match(
      /(?:we\s+are\s+(?:looking\s+for|hiring|seeking)|hiring\s+(?:for)?|seeking)\s+(?:a|an)\s+([A-Za-z0-9][A-Za-z0-9\s/+\-.&()]{2,65}?)(?:\s+(?:to\s+join|who\s+will|with\s+\d|at\s+|for\s+our)|[.,;\n]|$)/i
    );
    if (sentenceMatch && sentenceMatch[1]) {
      const candidate = sentenceMatch[1].trim();
      if (!isGenericRoleName(candidate)) {
        jobTitle = candidate.slice(0, 80);
      }
    }
  }

  if (!jobTitle) {
    for (const line of lines.slice(0, 5)) {
      if (boilerplateRegex.test(line)) continue;
      if (line.length >= 3 && line.length <= 80 && !line.includes("@") && !/^https?:/i.test(line)) {
        const cleaned = line
          .replace(/^(?:we are looking for|hiring|seeking)\s+(?:a|an)\s+/i, "")
          .replace(/[:\-–\s]+$/, "")
          .trim();
        if (cleaned && !isGenericRoleName(cleaned)) {
          jobTitle = cleaned.slice(0, 80);
          break;
        }
      }
    }
  }

  return { jobTitle, company };
}
