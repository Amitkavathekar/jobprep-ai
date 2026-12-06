export interface ResumeValidationErrorItem {
  field: string;
  label: string;
  message: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F\s.'-]{1,79}$/;
const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export function isValidUrlValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.includes(".") &&
      parsed.hostname.length >= 4
    );
  } catch {
    return false;
  }
}

export function isValidPhoneValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function parseSingleDateToken(
  token: string,
  maxFutureYears: number
): { value: number; isPresent: boolean } | null {
  const clean = token.trim();
  if (!clean) return null;
  if (/^(?:present|current|ongoing|now|till\s*date)$/i.test(clean)) {
    return { value: 9999 * 12, isPresent: true };
  }

  const maxYear = new Date().getFullYear() + maxFutureYears;

  const yearOnly = clean.match(/^(\d{4})$/);
  if (yearOnly) {
    const y = Number(yearOnly[1]);
    if (y < 1950 || y > maxYear) return null;
    return { value: y * 12, isPresent: false };
  }

  const ym = clean.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (ym) {
    const y = Number(ym[1]);
    const m = Number(ym[2]);
    const d = ym[3] ? Number(ym[3]) : 1;
    if (y < 1950 || y > maxYear || m < 1 || m > 12 || d < 1 || d > 31) return null;
    return { value: y * 12 + (m - 1), isPresent: false };
  }

  const dmy = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    const y = Number(dmy[3]);
    const m = p2 <= 12 ? p2 : p1;
    if (y < 1950 || y > maxYear || m < 1 || m > 12 || p1 < 1 || p1 > 31) return null;
    return { value: y * 12 + (m - 1), isPresent: false };
  }

  const my = clean.match(/^(\d{1,2})\/(\d{4})$/);
  if (my) {
    const m = Number(my[1]);
    const y = Number(my[2]);
    if (y < 1950 || y > maxYear || m < 1 || m > 12) return null;
    return { value: y * 12 + (m - 1), isPresent: false };
  }

  const monthYear = clean.match(/^(?:\d{1,2}(?:st|nd|rd|th)?\s+)?([A-Za-z]+)\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?)?,?\s+(\d{4})$/);
  if (monthYear) {
    const m = MONTH_NAME_MAP[monthYear[1].toLowerCase()];
    const y = Number(monthYear[2]);
    if (!m || y < 1950 || y > maxYear) return null;
    return { value: y * 12 + (m - 1), isPresent: false };
  }

  return null;
}

export function validateDateRangeString(
  raw: string,
  options: { allowPresent?: boolean; maxFutureYears?: number } = {}
): string | null {
  const clean = raw.trim();
  if (!clean) return null;

  const allowPresent = options.allowPresent ?? true;
  const maxFutureYears = options.maxFutureYears ?? 6;

  const directSingle = parseSingleDateToken(clean, maxFutureYears);
  if (directSingle) {
    if (directSingle.isPresent && !allowPresent) {
      return "Enter a valid date (e.g. 2022, Jan 2022, 2022-05, or Jan 2022 - Present).";
    }
    return null;
  }

  const parts = clean
    .split(/\s*(?:to|—|–|-)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 1) {
    const single = parseSingleDateToken(parts[0], maxFutureYears);
    if (!single || (single.isPresent && !allowPresent)) {
      return "Enter a valid date (e.g. 2022, Jan 2022, 2022-05, or Jan 2022 - Present).";
    }
    return null;
  }

  if (parts.length === 2) {
    const start = parseSingleDateToken(parts[0], maxFutureYears);
    const end = parseSingleDateToken(parts[1], maxFutureYears);
    if (!start || start.isPresent) {
      return "Start date must be a valid year or month/year (1950 or later).";
    }
    if (!end || (end.isPresent && !allowPresent)) {
      return allowPresent
        ? "End date must be a valid date or 'Present'."
        : "End date must be a valid year or month/year.";
    }
    if (!end.isPresent && end.value < start.value) {
      return "End date cannot be earlier than start date.";
    }
    return null;
  }

  return "Enter a valid date or range (e.g. Jan 2021 - Dec 2023).";
}

export function validateResumePayload(
  payload: Record<string, any>,
  options: { isCreate?: boolean } = {}
): ResumeValidationErrorItem[] {
  const errors: ResumeValidationErrorItem[] = [];
  const addError = (field: string, label: string, message: string) => {
    errors.push({ field, label, message });
  };

  if (payload.resume_title !== undefined) {
    const title = String(payload.resume_title || "").trim();
    if (!title || title.length < 2 || title.length > 120) {
      addError("resume_title", "Resume Title", "Resume title must be between 2 and 120 characters.");
    }
  } else if (options.isCreate) {
    addError("resume_title", "Resume Title", "Resume title is required.");
  }

  if (payload.candidate_name !== undefined) {
    const name = String(payload.candidate_name || "").trim();
    if (!name) {
      addError("candidate_name", "Candidate Name", "Candidate full name is required.");
    } else if (!NAME_RE.test(name)) {
      addError(
        "candidate_name",
        "Candidate Name",
        "Full name must be 2–80 characters and contain only letters, spaces, periods, hyphens, or apostrophes."
      );
    }
  }

  if (payload.job_title !== undefined) {
    const jobTitle = String(payload.job_title || "").trim();
    if (jobTitle) {
      if (jobTitle.length < 2 || jobTitle.length > 120) {
        addError("job_title", "Job Title", "Professional title must be between 2 and 120 characters.");
      } else if (/^[\d\W_]+$/.test(jobTitle)) {
        addError("job_title", "Job Title", "Professional title cannot contain only numbers or symbols.");
      }
    }
  }

  if (payload.personal_details && typeof payload.personal_details === "object") {
    const pd = payload.personal_details;
    if (pd.full_name !== undefined && String(pd.full_name).trim()) {
      const fn = String(pd.full_name).trim();
      if (!NAME_RE.test(fn)) {
        addError(
          "personal_details.full_name",
          "Full Name",
          "Full name must be 2–80 characters using valid name characters."
        );
      }
    }
    if (pd.email !== undefined && String(pd.email).trim()) {
      const email = String(pd.email).trim();
      if (!EMAIL_RE.test(email)) {
        addError("personal_details.email", "Email", "Please enter a valid email address.");
      }
    }
    if (pd.phone !== undefined && String(pd.phone).trim()) {
      if (!isValidPhoneValue(String(pd.phone))) {
        addError(
          "personal_details.phone",
          "Phone",
          "Please enter a valid phone number (10 to 15 digits)."
        );
      }
    }
    if (pd.location !== undefined && String(pd.location).trim()) {
      const loc = String(pd.location).trim();
      if (loc.length < 2 || loc.length > 120 || /^\d+$/.test(loc)) {
        addError("personal_details.location", "Location", "Location must be a valid city/region.");
      }
    }
    for (const [key, label] of [
      ["portfolio", "Portfolio URL"],
      ["linkedin", "LinkedIn URL"],
      ["github", "GitHub URL"],
    ] as const) {
      if (pd[key] !== undefined && String(pd[key]).trim()) {
        if (!isValidUrlValue(String(pd[key]))) {
          addError(`personal_details.${key}`, label, `${label} must be a valid URL.`);
        }
      }
    }
    if (Array.isArray(pd.other_links)) {
      pd.other_links.forEach((lnk: any, idx: number) => {
        if (String(lnk || "").trim() && !isValidUrlValue(String(lnk))) {
          addError(
            `personal_details.other_links.${idx}`,
            `Profile Link ${idx + 1}`,
            `Profile link ${idx + 1} must be a valid URL.`
          );
        }
      });
    }
  }

  if (payload.contact_info !== undefined && String(payload.contact_info).trim()) {
    const parts = String(payload.contact_info)
      .split(/\s*[·|]\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.includes("@") && !EMAIL_RE.test(part)) {
        addError("contact_info", "Contact Email", `Invalid email in contact info: "${part}".`);
      } else if (
        !part.includes("@") &&
        !/^https?:/i.test(part) &&
        /\d{4,}/.test(part) &&
        !/^\+?[\d\s().-]+$/.test(part)
      ) {
        addError("contact_info", "Contact Phone", `Invalid phone format in contact info: "${part}".`);
      } else if (
        !part.includes("@") &&
        !/^https?:/i.test(part) &&
        /^\+?[\d\s().-]+$/.test(part) &&
        !isValidPhoneValue(part)
      ) {
        addError(
          "contact_info",
          "Contact Phone",
          `Phone number "${part}" must contain 10 to 15 digits.`
        );
      }
    }
  }

  if (payload.resume_summary !== undefined) {
    const sum = String(payload.resume_summary || "").trim();
    if (sum.length > 4000) {
      addError("resume_summary", "Professional Summary", "Summary must be 4000 characters or fewer.");
    }
  }

  if (payload.skills !== undefined) {
    const skillsArr = Array.isArray(payload.skills)
      ? payload.skills.map((s) => String(s).trim()).filter(Boolean)
      : typeof payload.skills === "string"
      ? payload.skills
          .split(/[,\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    for (let i = 0; i < skillsArr.length; i++) {
      if (skillsArr[i].length > 60 || /^[^A-Za-z0-9+#.]+$/.test(skillsArr[i])) {
        addError(
          `skills.${i}`,
          "Skills",
          `Skill "${skillsArr[i]}" is invalid (max 60 characters, alphanumeric/tech symbols).`
        );
        break;
      }
    }
  }

  if (Array.isArray(payload.work_experience)) {
    payload.work_experience.forEach((exp: any, idx: number) => {
      if (!exp || typeof exp !== "object") return;
      const pos = String(exp.position || "").trim();
      const comp = String(exp.company || "").trim();
      const dur = String(exp.duration || "").trim();
      const desc = String(exp.description || "").trim();

      if (!pos || pos.length < 2 || pos.length > 120) {
        addError(
          `work_experience.${idx}.position`,
          `Experience #${idx + 1} Role`,
          `Work Experience #${idx + 1}: Job role/position is required (2–120 characters).`
        );
      }
      if (!comp || comp.length < 2 || comp.length > 120) {
        addError(
          `work_experience.${idx}.company`,
          `Experience #${idx + 1} Company`,
          `Work Experience #${idx + 1}: Company name is required (2–120 characters).`
        );
      }
      if (dur) {
        const dateErr = validateDateRangeString(dur, { allowPresent: true, maxFutureYears: 2 });
        if (dateErr) {
          addError(
            `work_experience.${idx}.duration`,
            `Experience #${idx + 1} Dates`,
            `Work Experience #${idx + 1}: ${dateErr}`
          );
        }
      }
      if (desc.length > 4000) {
        addError(
          `work_experience.${idx}.description`,
          `Experience #${idx + 1} Description`,
          `Work Experience #${idx + 1}: Description must be 4000 characters or fewer.`
        );
      }
    });
  }

  if (Array.isArray(payload.education)) {
    payload.education.forEach((edu: any, idx: number) => {
      if (!edu || typeof edu !== "object") return;
      const degree = String(edu.degree || "").trim();
      const inst = String(edu.institution || "").trim();
      const year = String(edu.year || "").trim();
      const gpa = String(edu.gpa || "").trim();

      if (!degree || degree.length < 2 || degree.length > 150) {
        addError(
          `education.${idx}.degree`,
          `Education #${idx + 1} Degree`,
          `Education #${idx + 1}: Degree / program is required (2–150 characters).`
        );
      }
      if (!inst || inst.length < 2 || inst.length > 150) {
        addError(
          `education.${idx}.institution`,
          `Education #${idx + 1} Institution`,
          `Education #${idx + 1}: Institution name is required (2–150 characters).`
        );
      }
      if (year) {
        const dateErr = validateDateRangeString(year, { allowPresent: true, maxFutureYears: 10 });
        if (dateErr) {
          addError(
            `education.${idx}.year`,
            `Education #${idx + 1} Dates`,
            `Education #${idx + 1}: ${dateErr}`
          );
        }
      }
      if (gpa) {
        const gpaMatch = gpa.match(/^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?)|%)?$/);
        if (gpaMatch) {
          const score = Number(gpaMatch[1]);
          const scale = gpaMatch[2] ? Number(gpaMatch[2]) : gpa.includes("%") ? 100 : 100;
          if (Number.isNaN(score) || score < 0 || scale <= 0 || score > scale) {
            addError(
              `education.${idx}.gpa`,
              `Education #${idx + 1} GPA`,
              `Education #${idx + 1}: Enter a valid GPA/percentage score.`
            );
          }
        } else if (!/^[A-Za-z0-9.+\s/%-]{1,25}$/.test(gpa)) {
          addError(
            `education.${idx}.gpa`,
            `Education #${idx + 1} GPA`,
            `Education #${idx + 1}: Enter a valid GPA/score.`
          );
        }
      }
    });
  }

  if (Array.isArray(payload.projects)) {
    payload.projects.forEach((proj: any, idx: number) => {
      if (!proj || typeof proj !== "object") return;
      const name = String(proj.name || "").trim();
      const url = String(proj.url || "").trim();
      const dur = String(proj.duration || "").trim();

      if (!name || name.length < 2 || name.length > 150) {
        addError(
          `projects.${idx}.name`,
          `Project #${idx + 1} Name`,
          `Project #${idx + 1}: Project name is required (2–150 characters).`
        );
      }
      if (url && !isValidUrlValue(url)) {
        addError(
          `projects.${idx}.url`,
          `Project #${idx + 1} URL`,
          `Project #${idx + 1}: Enter a valid project URL.`
        );
      }
      if (dur) {
        const dateErr = validateDateRangeString(dur, { allowPresent: true, maxFutureYears: 2 });
        if (dateErr) {
          addError(
            `projects.${idx}.duration`,
            `Project #${idx + 1} Dates`,
            `Project #${idx + 1}: ${dateErr}`
          );
        }
      }
    });
  }

  if (Array.isArray(payload.certifications)) {
    payload.certifications.forEach((cert: any, idx: number) => {
      if (!cert || typeof cert !== "object") return;
      const name = String(cert.name || "").trim();
      const date = String(cert.date || "").trim();
      const url = String(cert.credential_url || "").trim();

      if (!name || name.length < 2 || name.length > 150) {
        addError(
          `certifications.${idx}.name`,
          `Certification #${idx + 1}`,
          `Certification #${idx + 1}: Certification name is required (2–150 characters).`
        );
      }
      if (date) {
        const dateErr = validateDateRangeString(date, { allowPresent: false, maxFutureYears: 5 });
        if (dateErr) {
          addError(
            `certifications.${idx}.date`,
            `Certification #${idx + 1} Date`,
            `Certification #${idx + 1}: ${dateErr}`
          );
        }
      }
      if (url && !isValidUrlValue(url)) {
        addError(
          `certifications.${idx}.credential_url`,
          `Certification #${idx + 1} URL`,
          `Certification #${idx + 1}: Enter a valid credential URL.`
        );
      }
    });
  }

  return errors;
}
