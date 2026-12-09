import type { ParsedResumeRecord } from "@/components/ParsedResumePreviewModal";

export interface ResumeFieldError {
  field: string;
  label: string;
  message: string;
}

export interface ResumeValidationResult {
  isValid: boolean;
  errors: ResumeFieldError[];
  fieldErrors: Record<string, string>;
}

const EMAIL_RE =
  /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;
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

export function isValidResumeUrl(raw: string): boolean {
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

export function isValidResumePhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function isValidResumeEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return trimmed.length <= 254 && !trimmed.includes("..") && EMAIL_RE.test(trimmed);
}

const KEYBOARD_MASH_SUBSTR_RE =
  /(?:qwer|qwert|werty|rtyu|tyui|yuio|uiop|asdf|sdfg|dfgh|fghj|ghjk|hjkl|zxcv|xcvb|cvbn|vbnm|qazw|wsxe|edcr|poiu|lkjh|kjhg|jhgf|hgfd|gfds|fdsa|mnbv|nbvc|bvcx|vcxz)/i;

const KEYBOARD_MASH_WHOLE_RE =
  /^(?:qwe|wer|ert|rty|tyu|yui|uio|iop|asd|sdf|dfg|fgh|ghj|hjk|jkl|zxc|xcv|cvb|vbn|bnm)$/i;

const ALLOWED_VOWELLESS_TECH_TERMS = new Set([
  "html",
  "html5",
  "http",
  "https",
  "scss",
  "rxjs",
  "trpc",
  "grpc",
  "pnpm",
  "mvvm",
  "btrfs",
  "pgsql",
  "mssql",
  "tsql",
  "plsql",
  "docx",
  "xlsx",
  "pptx",
  "csrf",
  "xsrf",
  "ssrf",
  "rbac",
  "abac",
  "hrms",
  "sftp",
  "ftps",
  "ldaps",
  "mtls",
  "nvme",
  "hdmi",
  "rtos",
  "vhdl",
  "fpga",
  "mips",
  "riscv",
  "simd",
  "glsl",
  "hlsl",
  "wgsl",
  "spdx",
  "pkcs",
  "cidr",
  "dhcp",
  "snmp",
  "mpls",
  "vxlan",
  "ebpf",
  "sysctl",
  "chroot",
  "llvm",
  "clang",
  "nvcc",
  "nasm",
  "masm",
  "wasm",
  "wgpu",
  "glfw",
  "strace",
  "ltrace",
  "dtrace",
  "sync",
  "crypt",
  "bcrypt",
  "scrypt",
  "myth",
  "rhythm",
  "rhythms",
]);

const ALLOWED_TECH_MIXED_TOKEN_RE =
  /^(?:win32|base64|sha256|sha512|md5|x86_64|x86|x64|utf8|i18n|l10n|a11y|b2b|b2c|c2c|d2c|saas|paas|iaas|es6|es5|es2015|es2020|es2022|es2023|es2024|html5|css3|http2|http3|oauth2|web3|k8s|ec2|s3|s3s|v1|v2|v3|v4|vue2|vue3|react18|react19|angular17|node18|node20|node22|java8|java11|java17|java21|python3|log4j|mp3|mp4|h264|2d|3d|d3)$/i;

export function findCorruptedTextSnippet(raw: string): string | null {
  const cleaned = String(raw || "").trim();
  if (!cleaned) return null;

  // Ignore valid URLs and emails embedded in prose
  const withoutLinks = cleaned
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/www\.\S+/gi, " ")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]{2,}/g, " ");

  const tokens = withoutLinks.split(/\s+/).filter(Boolean);
  for (const rawToken of tokens) {
    const token = rawToken.replace(/^[\s.,;:!?()"'•\-–—*]+|[\s.,;:!?()"'•\-–—*]+$/g, "");
    if (!token) continue;

    // 1. Accidental bracket/backslash/backtick or stray symbol inside a word (e.g. "p[roject", "re@ct")
    if (/[A-Za-z][[\]\\`~^@$!%*?][A-Za-z]/.test(token)) {
      return token.slice(0, 32);
    }

    // 2. Repeated same lowercase letter 3+ times in a row (e.g. "aaa", "coussssss", "xxx")
    if (/([a-z])\1{2,}/.test(token)) {
      return token.slice(0, 32);
    }

    // 3. Repeated 2-letter key-mash 3+ times (e.g. "isdsdsd", "ababab")
    if (/([A-Za-z]{2})\1{2,}/i.test(token)) {
      return token.slice(0, 32);
    }

    // 4. Random digits jammed inside letters (e.g. "cou56556545rse"), excluding known tech tokens
    if (
      /[A-Za-z]{2,}\d{2,}[A-Za-z]{2,}/.test(token) &&
      !ALLOWED_TECH_MIXED_TOKEN_RE.test(token)
    ) {
      return token.slice(0, 32);
    }

    // 5. Alternating digit-letter scramble (e.g. "a1b2c3d")
    if (/[A-Za-z]\d+[A-Za-z]\d+[A-Za-z]/.test(token) && !ALLOWED_TECH_MIXED_TOKEN_RE.test(token)) {
      return token.slice(0, 32);
    }

    // 6. Long lowercase consonant run (6+ consonants in a row without vowel/y)
    if (/[bcdfghjklmnpqrstvwxz]{6,}/.test(token)) {
      return token.slice(0, 32);
    }

    // 7. Keyboard row mash sequences (whole 3-letter or 4+ letter substring)
    if (KEYBOARD_MASH_WHOLE_RE.test(token) || KEYBOARD_MASH_SUBSTR_RE.test(token)) {
      return token.slice(0, 32);
    }

    // 8. Purely lowercase 4+ letter word with zero vowels (e.g. "dkfg", "plmk", "trwq")
    if (
      /^[a-z]{4,}$/.test(token) &&
      !/[aeiouy]/.test(token) &&
      !ALLOWED_VOWELLESS_TECH_TERMS.has(token)
    ) {
      return token.slice(0, 32);
    }

    // 9. Abnormally long unbroken alphabetic token (28+ letters)
    if (/[A-Za-z]{28,}/.test(token)) {
      return token.slice(0, 32);
    }
  }

  return null;
}

export function validateTextContent(raw: string, fieldLabel: string): string | null {
  const snippet = findCorruptedTextSnippet(raw);
  if (!snippet) return null;
  return `${fieldLabel} contains meaningless or invalid text near "${snippet}". Please use meaningful words.`;
}

export function validateCandidateNameField(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "Candidate full name is required.";
  if (!NAME_RE.test(trimmed)) {
    return "Full name must be 2–80 characters and contain only letters, spaces, periods, hyphens, or apostrophes.";
  }
  return validateTextContent(trimmed, "Full Name");
}

export function validateJobRoleField(raw: string, required = false): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return required ? "Job role / position is required." : null;
  }
  if (trimmed.length < 2 || trimmed.length > 120) {
    return "Job role must be between 2 and 120 characters.";
  }
  if (/^[\d\W_]+$/.test(trimmed)) {
    return "Job role cannot contain only numbers or symbols.";
  }
  return validateTextContent(trimmed, "Job Role");
}

export function validateEmailField(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (!isValidResumeEmail(trimmed)) {
    return "Please enter a valid email address (e.g. name@example.com).";
  }
  return null;
}

export function validatePhoneField(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (!isValidResumePhone(trimmed)) {
    return "Please enter a valid phone number (10 to 15 digits).";
  }
  return null;
}

export function validateUrlField(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (!isValidResumeUrl(trimmed)) {
    return "Please enter a valid URL (e.g. yoursite.com).";
  }
  return null;
}

export function validateLocationField(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (trimmed.length < 2 || trimmed.length > 120 || /^\d+$/.test(trimmed)) {
    return "Please enter a valid city/region (e.g. Pune, Maharashtra).";
  }
  return validateTextContent(trimmed, "Location");
}

export function validateSkillField(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (trimmed.length > 60) {
    return `Skill "${trimmed.slice(0, 24)}..." must be 60 characters or fewer.`;
  }
  if (!/[A-Za-z]/.test(trimmed) || /^[^A-Za-z0-9+#.]+$/.test(trimmed)) {
    return `Skill "${trimmed}" must be a meaningful technology or skill name.`;
  }
  if (/[^A-Za-z0-9+#.\s/&()'-]/.test(trimmed)) {
    return `Skill "${trimmed}" contains invalid characters.`;
  }
  return validateTextContent(trimmed, "Skill");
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

export function validateDateRangeValue(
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

function validateGpaValue(gpa: string): string | null {
  const clean = gpa.trim();
  if (!clean) return null;
  const match = clean.match(/^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?)|%)?$/);
  if (match) {
    const score = Number(match[1]);
    const scale = match[2] ? Number(match[2]) : clean.includes("%") ? 100 : 100;
    if (Number.isNaN(score) || score < 0 || scale <= 0 || score > scale) {
      return "Enter a valid GPA/percentage score (e.g. 3.8/4.0, 8.5/10, or 85%).";
    }
    return null;
  }
  if (!/^[A-Za-z0-9.+\s/%-]{1,25}$/.test(clean)) {
    return "Enter a valid GPA or grade.";
  }
  return null;
}

export function validateParsedResumeRecord(record: ParsedResumeRecord | null): ResumeValidationResult {
  const errors: ResumeFieldError[] = [];
  const fieldErrors: Record<string, string> = {};

  if (!record) {
    return { isValid: true, errors, fieldErrors };
  }

  const add = (field: string, label: string, message: string) => {
    errors.push({ field, label, message });
    if (!fieldErrors[field]) fieldErrors[field] = message;
  };

  const pd = record.parsed_data || {};
  const personal = record.personal_details || pd.personal_details || {};

  // 1. Candidate Name
  const candidateName = (record.candidate_name ?? personal.full_name ?? "").trim();
  if (!candidateName) {
    add("candidate_name", "Full Name", "Candidate full name is required.");
  } else if (!NAME_RE.test(candidateName)) {
    add(
      "candidate_name",
      "Full Name",
      "Full name must be 2–80 characters and contain only letters, spaces, periods, hyphens, or apostrophes."
    );
  }

  // 2. Job Title / Headline
  const jobTitle = (record.job_title ?? pd.job_title ?? "").trim();
  if (jobTitle) {
    if (jobTitle.length < 2 || jobTitle.length > 120) {
      add("job_title", "Job Title", "Professional title must be between 2 and 120 characters.");
    } else if (/^[\d\W_]+$/.test(jobTitle)) {
      add("job_title", "Job Title", "Professional title cannot contain only numbers or symbols.");
    } else {
      const textErr = validateTextContent(jobTitle, "Job Title");
      if (textErr) add("job_title", "Job Title", textErr);
    }
  }

  // 3. Personal Details: Email, Phone, Location, URLs
  const email = (personal.email || "").trim();
  if (email && !isValidResumeEmail(email)) {
    add("email", "Email", "Please enter a valid email address (e.g. name@example.com).");
  }

  const phone = (personal.phone || "").trim();
  if (phone && !isValidResumePhone(phone)) {
    add("phone", "Phone", "Please enter a valid phone number (10 to 15 digits).");
  }

  const location = (personal.location || "").trim();
  if (location && (location.length < 2 || location.length > 120 || /^\d+$/.test(location))) {
    add("location", "Location", "Please enter a valid city/region (e.g. Bengaluru, India).");
  }

  const portfolio = (personal.portfolio || "").trim();
  if (portfolio && !isValidResumeUrl(portfolio)) {
    add("portfolio", "Website / Portfolio", "Website / Portfolio URL must be a valid URL.");
  }

  const linkedin = (personal.linkedin || "").trim();
  if (linkedin && !isValidResumeUrl(linkedin)) {
    add("linkedin", "LinkedIn", "LinkedIn URL must be a valid URL.");
  }

  const github = (personal.github || "").trim();
  if (github && !isValidResumeUrl(github)) {
    add("github", "GitHub", "GitHub URL must be a valid URL.");
  }

  (personal.other_links || []).forEach((lnk, idx) => {
    if (lnk && lnk.trim() && !isValidResumeUrl(lnk)) {
      add(`other_links.${idx}`, `Profile Link ${idx + 1}`, `Profile link ${idx + 1} must be a valid URL.`);
    }
  });

  // Fallback contact_info validation
  if (!personal.email && !personal.phone && record.contact_info) {
    const parts = record.contact_info
      .split(/\s*[·|]\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.includes("@") && !isValidResumeEmail(part)) {
        add("email", "Email", `Invalid email address: "${part}".`);
      } else if (
        !part.includes("@") &&
        !/^https?:/i.test(part) &&
        /^\+?[\d\s().-]+$/.test(part) &&
        !isValidResumePhone(part)
      ) {
        add("phone", "Phone", `Phone number "${part}" must contain 10 to 15 digits.`);
      }
    }
  }

  // 4. Professional Summary
  const summary = (record.resume_summary ?? pd.summary ?? "").trim();
  if (summary.length > 4000) {
    add("resume_summary", "Professional Summary", "Professional summary must be 4000 characters or fewer.");
  } else if (summary) {
    const sumErr = validateTextContent(summary, "Professional Summary");
    if (sumErr) add("resume_summary", "Professional Summary", sumErr);
  }

  // 5. Skills (flat skills + categorized skills: Languages, Frameworks & Libraries, Tools & Platforms)
  const skills =
    (Array.isArray(record.skills) && record.skills.length > 0 ? record.skills : pd.skills) || [];
  for (let i = 0; i < skills.length; i++) {
    const sk = String(skills[i] || "").trim();
    if (!sk) continue;
    const skErr = validateSkillField(sk);
    if (skErr) {
      add(`skills.${i}`, "Skills", skErr);
      break;
    }
  }

  const skillCategories = Array.isArray(pd.skill_categories) ? pd.skill_categories : [];
  for (let ci = 0; ci < skillCategories.length; ci++) {
    const cat = skillCategories[ci];
    const catName = String(cat?.category || "").trim();
    if (catName) {
      if (/^[\d\W_]+$/.test(catName)) {
        add(
          `skill_categories.${ci}.category`,
          "Skill Category",
          `Skill category "${catName}" cannot contain only numbers or symbols.`
        );
      } else {
        const catErr = validateTextContent(catName, "Skill Category");
        if (catErr) add(`skill_categories.${ci}.category`, "Skill Category", catErr);
      }
    }
    const items = Array.isArray(cat?.items) ? cat.items : [];
    for (let si = 0; si < items.length; si++) {
      const sk = String(items[si] || "").trim();
      if (!sk) continue;
      const skErr = validateSkillField(sk);
      if (skErr) {
        add(`skill_categories.${ci}.items.${si}`, catName || "Skills", skErr);
        break;
      }
    }
  }

  // 6. Work Experience
  const workExp =
    (Array.isArray(record.work_experience) && record.work_experience.length > 0
      ? record.work_experience
      : pd.work_experience) || [];
  workExp.forEach((exp, idx) => {
    const pos = (exp.position || "").trim();
    const comp = (exp.company || "").trim();
    const dur = (exp.duration || "").trim();
    const desc = (exp.description || "").trim();

    if (!pos || pos.length < 2 || pos.length > 120) {
      add(
        `work_experience.${idx}.position`,
        `Experience #${idx + 1} Role`,
        `Work Experience #${idx + 1}: Job title/position is required (2–120 characters).`
      );
    }
    if (!comp || comp.length < 2 || comp.length > 120) {
      add(
        `work_experience.${idx}.company`,
        `Experience #${idx + 1} Company`,
        `Work Experience #${idx + 1}: Company name is required (2–120 characters).`
      );
    }
    if (dur) {
      const dateErr = validateDateRangeValue(dur, { allowPresent: true, maxFutureYears: 2 });
      if (dateErr) {
        add(`work_experience.${idx}.duration`, `Experience #${idx + 1} Dates`, `Work Experience #${idx + 1}: ${dateErr}`);
      }
    }
    if (desc.length > 4000) {
      add(
        `work_experience.${idx}.description`,
        `Experience #${idx + 1} Description`,
        `Work Experience #${idx + 1}: Description must be 4000 characters or fewer.`
      );
    } else if (desc) {
      const descErr = validateTextContent(desc, `Work Experience #${idx + 1} Description`);
      if (descErr) {
        add(`work_experience.${idx}.description`, `Experience #${idx + 1} Description`, descErr);
      }
    }
    if (pos) {
      const roleErr = validateTextContent(pos, `Work Experience #${idx + 1} Role`);
      if (roleErr) add(`work_experience.${idx}.position`, `Experience #${idx + 1} Role`, roleErr);
    }
    if (comp) {
      const compErr = validateTextContent(comp, `Work Experience #${idx + 1} Company`);
      if (compErr) add(`work_experience.${idx}.company`, `Experience #${idx + 1} Company`, compErr);
    }
  });

  // 7. Education
  const education =
    (Array.isArray(record.education) && record.education.length > 0
      ? record.education
      : pd.education) || [];
  education.forEach((edu, idx) => {
    const degree = (edu.degree || "").trim();
    const institution = (edu.institution || "").trim();
    const year = (edu.year || "").trim();
    const gpa = (edu.gpa || "").trim();
    const details = (edu.details || "").trim();

    if (!degree || degree.length < 2 || degree.length > 150) {
      add(
        `education.${idx}.degree`,
        `Education #${idx + 1} Degree`,
        `Education #${idx + 1}: Degree / program is required (2–150 characters).`
      );
    } else {
      const degErr = validateTextContent(degree, `Education #${idx + 1} Degree`);
      if (degErr) add(`education.${idx}.degree`, `Education #${idx + 1} Degree`, degErr);
    }
    if (!institution || institution.length < 2 || institution.length > 150) {
      add(
        `education.${idx}.institution`,
        `Education #${idx + 1} Institution`,
        `Education #${idx + 1}: Institution name is required (2–150 characters).`
      );
    } else {
      const instErr = validateTextContent(institution, `Education #${idx + 1} Institution`);
      if (instErr) add(`education.${idx}.institution`, `Education #${idx + 1} Institution`, instErr);
    }
    if (details) {
      const detErr = validateTextContent(details, `Education #${idx + 1} Details`);
      if (detErr) add(`education.${idx}.details`, `Education #${idx + 1} Details`, detErr);
    }
    if (year) {
      const dateErr = validateDateRangeValue(year, { allowPresent: true, maxFutureYears: 10 });
      if (dateErr) {
        add(`education.${idx}.year`, `Education #${idx + 1} Dates`, `Education #${idx + 1}: ${dateErr}`);
      }
    }
    if (gpa) {
      const gpaErr = validateGpaValue(gpa);
      if (gpaErr) {
        add(`education.${idx}.gpa`, `Education #${idx + 1} GPA`, `Education #${idx + 1}: ${gpaErr}`);
      }
    }
  });

  // 8. Projects
  const projects =
    (Array.isArray(record.projects) && record.projects.length > 0
      ? record.projects
      : pd.projects) || [];
  projects.forEach((proj, idx) => {
    const name = (proj.name || "").trim();
    const url = (proj.url || "").trim();
    const dur = (proj.duration || "").trim();
    const desc = (proj.description || "").trim();
    const tech = (proj.technologies || "").trim();

    if (!name || name.length < 2 || name.length > 150) {
      add(
        `projects.${idx}.name`,
        `Project #${idx + 1} Name`,
        `Project #${idx + 1}: Project name is required (2–150 characters).`
      );
    } else {
      const nameErr = validateTextContent(name, `Project #${idx + 1} Name`);
      if (nameErr) add(`projects.${idx}.name`, `Project #${idx + 1} Name`, nameErr);
    }
    if (tech) {
      const techErr = validateTextContent(tech, `Project #${idx + 1} Technologies`);
      if (techErr) add(`projects.${idx}.technologies`, `Project #${idx + 1} Technologies`, techErr);
    }
    if (desc.length > 4000) {
      add(
        `projects.${idx}.description`,
        `Project #${idx + 1} Description`,
        `Project #${idx + 1}: Description must be 4000 characters or fewer.`
      );
    } else if (desc) {
      const descErr = validateTextContent(desc, `Project #${idx + 1} Description`);
      if (descErr) add(`projects.${idx}.description`, `Project #${idx + 1} Description`, descErr);
    }
    if (url && !isValidResumeUrl(url)) {
      add(
        `projects.${idx}.url`,
        `Project #${idx + 1} URL`,
        `Project #${idx + 1}: Enter a valid project URL.`
      );
    }
    if (dur) {
      const dateErr = validateDateRangeValue(dur, { allowPresent: true, maxFutureYears: 2 });
      if (dateErr) {
        add(`projects.${idx}.duration`, `Project #${idx + 1} Dates`, `Project #${idx + 1}: ${dateErr}`);
      }
    }
  });

  // 9. Certifications
  const certs =
    (Array.isArray(record.certifications) && record.certifications.length > 0
      ? record.certifications
      : pd.certifications) || [];
  certs.forEach((cert, idx) => {
    const name = (cert.name || "").trim();
    const date = (cert.date || "").trim();
    const url = (cert.credential_url || "").trim();

    if (!name || name.length < 2 || name.length > 150) {
      add(
        `certifications.${idx}.name`,
        `Certification #${idx + 1}`,
        `Certification #${idx + 1}: Certification name is required (2–150 characters).`
      );
    } else {
      const certErr = validateTextContent(name, `Certification #${idx + 1} Name`);
      if (certErr) add(`certifications.${idx}.name`, `Certification #${idx + 1} Name`, certErr);
    }
    if (cert.issuer && cert.issuer.trim()) {
      const issErr = validateTextContent(cert.issuer, `Certification #${idx + 1} Issuer`);
      if (issErr) add(`certifications.${idx}.issuer`, `Certification #${idx + 1} Issuer`, issErr);
    }
    if (date) {
      const dateErr = validateDateRangeValue(date, { allowPresent: false, maxFutureYears: 5 });
      if (dateErr) {
        add(`certifications.${idx}.date`, `Certification #${idx + 1} Date`, `Certification #${idx + 1}: ${dateErr}`);
      }
    }
    if (url && !isValidResumeUrl(url)) {
      add(
        `certifications.${idx}.credential_url`,
        `Certification #${idx + 1} URL`,
        `Certification #${idx + 1}: Enter a valid credential URL.`
      );
    }
  });

  // 10. Achievements & Additional Sections
  const achievements =
    (Array.isArray(record.achievements) && record.achievements.length > 0
      ? record.achievements
      : pd.achievements) || [];
  achievements.forEach((ach, idx) => {
    const txt = String(ach || "").trim();
    if (txt) {
      const achErr = validateTextContent(txt, `Achievement #${idx + 1}`);
      if (achErr) add(`achievements.${idx}`, `Achievement #${idx + 1}`, achErr);
    }
  });

  (pd.additional_sections || []).forEach((sec, idx) => {
    const title = (sec.title || "").trim();
    const content = (sec.content || "").trim();
    if (title) {
      const tErr = validateTextContent(title, `Section #${idx + 1} Title`);
      if (tErr) add(`additional_sections.${idx}.title`, `Section #${idx + 1} Title`, tErr);
    }
    if (content) {
      const cErr = validateTextContent(content, sec.title || `Section #${idx + 1}`);
      if (cErr) add(`additional_sections.${idx}.content`, sec.title || `Section #${idx + 1}`, cErr);
    }
  });

  return {
    isValid: errors.length === 0,
    errors,
    fieldErrors,
  };
}

export interface ModalResumeFormFields {
  resumeTitle: string;
  candidateName: string;
  jobTitle: string;
  contactInfo: string;
  contactParts: string[];
  summary: string;
  skillsText: string;
  workExperiences: Array<{
    company: string;
    position: string;
    duration: string;
    location?: string;
    description: string;
  }>;
  educations: Array<{
    degree: string;
    institution: string;
    year: string;
    gpa?: string;
    details?: string;
  }>;
  projects: Array<{
    name: string;
    description: string;
    technologies: string;
    url?: string;
    duration?: string;
  }>;
  certifications: Array<{
    name: string;
    issuer?: string;
    date?: string;
    credential_url?: string;
  }>;
  achievementsText: string;
  resumeSections: Array<{
    title: string;
    content: string;
    isHeader?: boolean;
  }>;
}

export function validateModalResumeFields(fields: ModalResumeFormFields): ResumeValidationResult {
  const errors: ResumeFieldError[] = [];
  const fieldErrors: Record<string, string> = {};

  const add = (field: string, label: string, message: string) => {
    errors.push({ field, label, message });
    if (!fieldErrors[field]) fieldErrors[field] = message;
  };

  const title = fields.resumeTitle.trim();
  if (!title || title.length < 2 || title.length > 120) {
    add("resumeTitle", "Resume Title", "Resume title is required (2–120 characters).");
  }

  const candName = fields.candidateName.trim();
  if (!candName) {
    add("candidateName", "Candidate Name", "Candidate name is required.");
  } else if (!NAME_RE.test(candName)) {
    add(
      "candidateName",
      "Candidate Name",
      "Full name must be 2–80 characters and contain only letters, spaces, periods, hyphens, or apostrophes."
    );
  }

  const jt = fields.jobTitle.trim();
  if (jt) {
    if (jt.length < 2 || jt.length > 120) {
      add("jobTitle", "Professional Title", "Professional title must be 2–120 characters.");
    } else if (/^[\d\W_]+$/.test(jt)) {
      add("jobTitle", "Professional Title", "Professional title cannot contain only numbers or symbols.");
    }
  }

  if (fields.contactParts.length > 0) {
    fields.contactParts.forEach((part, idx) => {
      const trimmed = part.trim();
      if (!trimmed) {
        add(`contactPart.${idx}`, `Contact #${idx + 1}`, "Contact item cannot be empty.");
        return;
      }
      if (trimmed.includes("@")) {
        if (!isValidResumeEmail(trimmed)) {
          add(`contactPart.${idx}`, "Email", "Please enter a valid email address.");
        }
      } else if (/^https?:\/\//i.test(trimmed) || /linkedin\.com|github\.com|www\./i.test(trimmed)) {
        if (!isValidResumeUrl(trimmed)) {
          add(`contactPart.${idx}`, "Profile URL", "Please enter a valid URL.");
        }
      } else if (/^\+?[\d\s().-]+$/.test(trimmed) || /\d{5,}/.test(trimmed)) {
        if (!isValidResumePhone(trimmed)) {
          add(`contactPart.${idx}`, "Phone", "Phone number must contain 10 to 15 digits.");
        }
      } else if (trimmed.length < 2 || trimmed.length > 120) {
        add(`contactPart.${idx}`, "Location", "Location must be 2–120 characters.");
      }
    });
  } else if (fields.contactInfo.trim()) {
    const parts = fields.contactInfo
      .split(/\s*[·|]\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.includes("@") && !isValidResumeEmail(part)) {
        add("contactInfo", "Contact Info", `Invalid email address: "${part}".`);
      } else if (!part.includes("@") && !/^https?:/i.test(part) && /\d{5,}/.test(part) && !isValidResumePhone(part)) {
        add("contactInfo", "Contact Info", `Phone "${part}" must contain 10 to 15 digits.`);
      }
    }
  }

  if (fields.summary.trim().length > 4000) {
    add("summary", "Professional Summary", "Summary must be 4000 characters or fewer.");
  } else if (fields.summary.trim()) {
    const sumErr = validateTextContent(fields.summary, "Professional Summary");
    if (sumErr) add("summary", "Professional Summary", sumErr);
  }

  if (fields.skillsText.trim()) {
    const skillItems = fields.skillsText
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (skillItems.length === 0) {
      add("skillsText", "Skills", "Enter at least one valid skill separated by commas.");
    } else {
      for (const sk of skillItems) {
        if (sk.length > 60 || /^[^A-Za-z0-9+#.]+$/.test(sk)) {
          add("skillsText", "Skills", `Skill "${sk}" is invalid (max 60 characters).`);
          break;
        }
        const skErr = validateTextContent(sk, "Skills");
        if (skErr) {
          add("skillsText", "Skills", skErr);
          break;
        }
      }
    }
  }

  fields.workExperiences.forEach((exp, idx) => {
    if (!exp.position.trim() || exp.position.trim().length < 2) {
      add(`work.${idx}.position`, `Experience #${idx + 1} Role`, "Job role/position is required (min 2 chars).");
    } else {
      const err = validateTextContent(exp.position, `Experience #${idx + 1} Role`);
      if (err) add(`work.${idx}.position`, `Experience #${idx + 1} Role`, err);
    }
    if (!exp.company.trim() || exp.company.trim().length < 2) {
      add(`work.${idx}.company`, `Experience #${idx + 1} Company`, "Company name is required (min 2 chars).");
    } else {
      const err = validateTextContent(exp.company, `Experience #${idx + 1} Company`);
      if (err) add(`work.${idx}.company`, `Experience #${idx + 1} Company`, err);
    }
    if (exp.duration.trim()) {
      const err = validateDateRangeValue(exp.duration, { allowPresent: true, maxFutureYears: 2 });
      if (err) {
        add(`work.${idx}.duration`, `Experience #${idx + 1} Dates`, err);
      }
    }
    if (exp.description.trim().length > 4000) {
      add(`work.${idx}.description`, `Experience #${idx + 1} Description`, "Description must be 4000 characters or fewer.");
    } else if (exp.description.trim()) {
      const err = validateTextContent(exp.description, `Experience #${idx + 1} Description`);
      if (err) add(`work.${idx}.description`, `Experience #${idx + 1} Description`, err);
    }
  });

  fields.educations.forEach((edu, idx) => {
    if (!edu.degree.trim() || edu.degree.trim().length < 2) {
      add(`education.${idx}.degree`, `Education #${idx + 1} Degree`, "Degree is required (min 2 chars).");
    } else {
      const err = validateTextContent(edu.degree, `Education #${idx + 1} Degree`);
      if (err) add(`education.${idx}.degree`, `Education #${idx + 1} Degree`, err);
    }
    if (!edu.institution.trim() || edu.institution.trim().length < 2) {
      add(`education.${idx}.institution`, `Education #${idx + 1} Institution`, "Institution is required (min 2 chars).");
    } else {
      const err = validateTextContent(edu.institution, `Education #${idx + 1} Institution`);
      if (err) add(`education.${idx}.institution`, `Education #${idx + 1} Institution`, err);
    }
    if (edu.year.trim()) {
      const err = validateDateRangeValue(edu.year, { allowPresent: true, maxFutureYears: 10 });
      if (err) {
        add(`education.${idx}.year`, `Education #${idx + 1} Dates`, err);
      }
    }
    if (edu.gpa && edu.gpa.trim()) {
      const gpaErr = validateGpaValue(edu.gpa);
      if (gpaErr) {
        add(`education.${idx}.gpa`, `Education #${idx + 1} GPA`, gpaErr);
      }
    }
  });

  fields.projects.forEach((proj, idx) => {
    if (!proj.name.trim() || proj.name.trim().length < 2) {
      add(`project.${idx}.name`, `Project #${idx + 1} Name`, "Project name is required (min 2 chars).");
    } else {
      const err = validateTextContent(proj.name, `Project #${idx + 1} Name`);
      if (err) add(`project.${idx}.name`, `Project #${idx + 1} Name`, err);
    }
    if (proj.url && proj.url.trim() && !isValidResumeUrl(proj.url)) {
      add(`project.${idx}.url`, `Project #${idx + 1} URL`, "Please enter a valid project URL.");
    }
    if (proj.technologies && proj.technologies.trim()) {
      const err = validateTextContent(proj.technologies, `Project #${idx + 1} Technologies`);
      if (err) add(`project.${idx}.technologies`, `Project #${idx + 1} Technologies`, err);
    }
    if (proj.description && proj.description.trim()) {
      const err = validateTextContent(proj.description, `Project #${idx + 1} Description`);
      if (err) add(`project.${idx}.description`, `Project #${idx + 1} Description`, err);
    }
  });

  fields.certifications.forEach((cert, idx) => {
    if (!cert.name.trim() || cert.name.trim().length < 2) {
      add(`cert.${idx}.name`, `Certification #${idx + 1} Name`, "Certification name is required (min 2 chars).");
    } else {
      const err = validateTextContent(cert.name, `Certification #${idx + 1} Name`);
      if (err) add(`cert.${idx}.name`, `Certification #${idx + 1} Name`, err);
    }
    if (cert.issuer && cert.issuer.trim()) {
      const err = validateTextContent(cert.issuer, `Certification #${idx + 1} Issuer`);
      if (err) add(`cert.${idx}.issuer`, `Certification #${idx + 1} Issuer`, err);
    }
    if (cert.date && cert.date.trim()) {
      const err = validateDateRangeValue(cert.date, { allowPresent: false, maxFutureYears: 5 });
      if (err) {
        add(`cert.${idx}.date`, `Certification #${idx + 1} Date`, err);
      }
    }
    if (cert.credential_url && cert.credential_url.trim() && !isValidResumeUrl(cert.credential_url)) {
      add(`cert.${idx}.credential_url`, `Certification #${idx + 1} URL`, "Please enter a valid credential URL.");
    }
  });

  if (fields.achievementsText.trim()) {
    const achErr = validateTextContent(fields.achievementsText, "Achievements");
    if (achErr) add("achievementsText", "Achievements", achErr);
  }

  fields.resumeSections.forEach((sec, idx) => {
    if (!sec.isHeader && sec.content.trim() && !sec.title.trim()) {
      add(`section.${idx}.title`, `Section #${idx + 1} Title`, "Section title is required.");
    } else if (sec.title.trim()) {
      const tErr = validateTextContent(sec.title, `Section #${idx + 1} Title`);
      if (tErr) add(`section.${idx}.title`, `Section #${idx + 1} Title`, tErr);
    }
    if (sec.content.trim()) {
      const cErr = validateTextContent(sec.content, sec.title || `Section #${idx + 1}`);
      if (cErr) add(`section.${idx}.content`, sec.title || `Section #${idx + 1}`, cErr);
    }
  });

  return {
    isValid: errors.length === 0,
    errors,
    fieldErrors,
  };
}
