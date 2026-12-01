export interface User {
  fullName: string;
  email: string;
  portfolioUrl?: string;
  professionalTitle?: string;
  bio?: string;
  avatarUrl?: string;
  phoneNo?: string;
  github?: string;
  linkedin?: string;
  location?: string;
}


export interface EducationDegree {
  degreeName: string;
  fieldOfStudy: string;
  institution: string;
  startYear: number;
  endYear: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  plan: string; // 'Basic' | 'Plus' | 'Pro' | 'Elite' | 'None'
  planExpiry?: string;
  status: 'Active' | 'Suspended' | 'Expired';
  joined: string;
  spent: string;
  phone?: string;
  location?: string;
  mockCount?: number;
  atsCount?: number;
}
