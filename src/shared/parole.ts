export interface Conduct {
  served: number; // connected seconds in custody, including uninterrupted remand
  required: number;
  denied?: 'Misconduct' | 'Contraband' | 'Breakout attempt' | 'Prior sentences' | 'Parole revoked';
}

export interface Appointment {
  id: string;
  place: number;
  court: string;
  day: number;
  date: string;
  open: boolean;
}

export interface Parole {
  room: string;
  until: number;
  visits: number;
  next?: Appointment;
}

export function paroleNotice(p?: Parole): string {
  if (!p) return '';
  if (!p.next) return 'Parole · Check-ins complete';
  return 'Parole ' + p.room + ' · ' + (p.next.open ? 'today before 5 PM' : p.next.date + ' · 9 AM–5 PM');
}
