/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { count } from "@/lib/i18n/count";
import type en from "../en/access";

/** Dutch: areas, access levels and permission templates (lib/access.ts). Same keys as ../en/access.ts. */
const nl: typeof en = {
  fullAccess: "Volledige toegang",
  customAccess: "Aangepaste toegang",
  levels: { 0: "Geen toegang", 1: "Bekijken", 2: "Bewerken", 3: "Bewerken + verwijderen" },
  groups: { People: "Mensen", Operations: "Operatie", Finance: "Financiën", System: "Systeem" },
  areas: {
    drivers: {
      label: "Chauffeurs",
      hint: "Chauffeurslijst en profielen. Bewerken + verwijderen wist ook controlemeldingen. Namen blijven zichtbaar op andere pagina’s.",
    },
    private: {
      label: "Privégegevens",
      hint: "BSN, IBAN, ID-nummer en adres. Bekijken maakt ze zichtbaar (elke keer wordt vastgelegd).",
    },
    applications: { label: "Sollicitaties", hint: "Sollicitaties via de website." },
    documents: { label: "Documenten", hint: "Bekijken: de lijst en vervaldatums. Bewerken: ook bestanden openen, uploaden en wijzigen." },
    contracts: { label: "Contracten & huisvesting", hint: "Arbeidscontracten en huisvesting." },
    leave: { label: "Verlof", hint: "Vakantie- en ATV-saldi." },
    planning: { label: "Planning", hint: "Het rooster en aanvragen van partners." },
    placements: { label: "Plaatsingen", hint: "Welke chauffeur waar werkt." },
    partners: { label: "Partners & depots", hint: "Partnerbedrijven en depots. Namen blijven zichtbaar op andere pagina’s." },
    fleet: { label: "Wagenpark & uitrusting", hint: "Voertuigen, tankpassen en uitrusting." },
    hours: { label: "Uren", hint: "Urenstaten en geïmporteerde diensten." },
    partner_work: { label: "Partnerwerk", hint: "Werkregels uit partneroverzichten." },
    invoicing: { label: "Facturatie", hint: "Facturen en partneroverzichten." },
    deductions: { label: "Inhoudingen", hint: "Boetes, schade en andere inhoudingen." },
    payroll: { label: "Salarisadministratie", hint: "Loonperiodes, loonregels en looncodes." },
    bank: { label: "Bank", hint: "Banktransacties." },
    company: { label: "Bedrijfsgegevens", hint: "Naam, KVK, adres en betaaltermijn op facturen." },
    logs: { label: "Activiteitenlog", hint: "Wie wat deed, en wanneer." },
  },
  templates: {
    HR: { name: "HR", text: "Chauffeurs, privégegevens, documenten, sollicitaties, contracten en verlof." },
    Recruiter: { name: "Recruiter", text: "Sollicitaties, nieuwe chauffeurs, documenten en plaatsingen." },
    Planner: { name: "Planner", text: "Planning, plaatsingen, partners, wagenpark en uren." },
    Finance: { name: "Financiën", text: "Uren, facturatie, partnerwerk, inhoudingen, salarisadministratie en bank." },
  },
  summary: (areas, edits) => `${count(areas, "onderdeel", "onderdelen")}${edits ? ` · bewerkt ${edits}` : " · alleen bekijken"}`,
  everything: "Alles, inclusief het team",
  noAreas: "Nog geen onderdelen",
};

export default nl;
