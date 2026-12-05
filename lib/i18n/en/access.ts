/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";

/** English: areas, access levels and permission templates (lib/access.ts). Dutch is in ../nl/access.ts with the same keys. */
const en = {
  fullAccess: "Full access",
  customAccess: "Custom access",
  /** Level names: 0 no access · 1 view · 2 edit · 3 edit and delete. */
  levels: { 0: "No access", 1: "View", 2: "Edit", 3: "Edit + delete" },
  groups: { People: "People", Operations: "Operations", Finance: "Finance", System: "System" },
  areas: {
    drivers: {
      label: "Drivers",
      hint: "Driver list and profiles. Edit + delete also clears review flags. Names stay visible on other pages.",
    },
    private: { label: "Private details", hint: "BSN, IBAN, ID number and address. View reveals them (every reveal is logged)." },
    applications: { label: "Applications", hint: "Applications from the website." },
    documents: { label: "Documents", hint: "View: the list and expiry dates. Edit: also open, upload and change the files." },
    contracts: { label: "Contracts & housing", hint: "Employment contracts and housing." },
    leave: { label: "Leave", hint: "Holiday and ATV balances." },
    planning: { label: "Planning", hint: "The roster and partner requests." },
    placements: { label: "Placements", hint: "Which driver works where." },
    partners: { label: "Partners & depots", hint: "Partner companies and depots. Names stay visible on other pages." },
    fleet: { label: "Fleet & equipment", hint: "Vehicles, fuel cards and equipment." },
    hours: { label: "Hours", hint: "Timesheets and imported shifts." },
    partner_work: { label: "Partner work", hint: "Work lines from partner statements." },
    invoicing: { label: "Invoicing", hint: "Invoices and partner statements." },
    deductions: { label: "Deductions", hint: "Fines, damage and other deductions." },
    payroll: { label: "Payroll", hint: "Pay periods, pay lines and pay codes." },
    bank: { label: "Bank", hint: "Bank transactions." },
    company: { label: "Company details", hint: "Name, KVK, address and payment term on invoices." },
    logs: { label: "Activity log", hint: "Who did what, and when." },
  },
  templates: {
    HR: { name: "HR", text: "Drivers, private details, documents, applications, contracts and leave." },
    Recruiter: { name: "Recruiter", text: "Applications, new drivers, documents and placements." },
    Planner: { name: "Planner", text: "Planning, placements, partners, fleet and hours." },
    Finance: { name: "Finance", text: "Hours, invoicing, partner work, deductions, payroll and bank." },
  },
  /** Team list line: "7 areas · edits 3" or "2 areas · view only". */
  summary: (areas: number, edits: number) => `${count(areas, "area", "areas")}${edits ? ` · edits ${edits}` : " · view only"}`,
  /** Profile menu: what this person can open. */
  everything: "Everything, including the team",
  noAreas: "No areas yet",
};

export default en;
