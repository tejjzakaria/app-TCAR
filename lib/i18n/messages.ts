/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import en_common from "./en/common";
import en_nav from "./en/nav";
import en_pages from "./en/pages";
import en_signin from "./en/signin";
import en_auth from "./en/auth";
import en_notify from "./en/notify";
import en_access from "./en/access";
import en_ui from "./en/ui";
import en_table from "./en/table";
import en_newDriver from "./en/newDriver";
import en_upload from "./en/upload";
import en_extract from "./en/extract";
import en_documents from "./en/documents";
import en_dashboard from "./en/dashboard";
import en_drivers from "./en/drivers";
import en_driver from "./en/driver";
import en_applications from "./en/applications";
import en_leave from "./en/leave";
import en_planning from "./en/planning";
import en_placements from "./en/placements";
import en_partners from "./en/partners";
import en_fleet from "./en/fleet";
import en_hours from "./en/hours";
import en_partnerWork from "./en/partnerWork";
import en_invoicing from "./en/invoicing";
import en_deductions from "./en/deductions";
import en_payroll from "./en/payroll";
import en_bank from "./en/bank";
import en_logs from "./en/logs";
import en_settings from "./en/settings";
import en_availability from "./en/availability";
import en_driverApp from "./en/driverApp";
import en_team from "./en/team";
import nl_common from "./nl/common";
import nl_nav from "./nl/nav";
import nl_pages from "./nl/pages";
import nl_signin from "./nl/signin";
import nl_auth from "./nl/auth";
import nl_notify from "./nl/notify";
import nl_access from "./nl/access";
import nl_ui from "./nl/ui";
import nl_table from "./nl/table";
import nl_newDriver from "./nl/newDriver";
import nl_upload from "./nl/upload";
import nl_extract from "./nl/extract";
import nl_documents from "./nl/documents";
import nl_dashboard from "./nl/dashboard";
import nl_drivers from "./nl/drivers";
import nl_driver from "./nl/driver";
import nl_applications from "./nl/applications";
import nl_leave from "./nl/leave";
import nl_planning from "./nl/planning";
import nl_placements from "./nl/placements";
import nl_partners from "./nl/partners";
import nl_fleet from "./nl/fleet";
import nl_hours from "./nl/hours";
import nl_partnerWork from "./nl/partnerWork";
import nl_invoicing from "./nl/invoicing";
import nl_deductions from "./nl/deductions";
import nl_payroll from "./nl/payroll";
import nl_bank from "./nl/bank";
import nl_logs from "./nl/logs";
import nl_settings from "./nl/settings";
import nl_availability from "./nl/availability";
import nl_driverApp from "./nl/driverApp";
import nl_team from "./nl/team";

/**
 * Every text in the portal, per language and per area ("namespace"). English
 * is the source: each Dutch file is typed against its English twin, so a key
 * missing or extra in either language is a type error. Texts are strings or
 * functions returning strings (for numbers, names and plurals).
 */
export const MESSAGES = {
  en: {
    common: en_common,
    nav: en_nav,
    pages: en_pages,
    signin: en_signin,
    auth: en_auth,
    notify: en_notify,
    access: en_access,
    ui: en_ui,
    table: en_table,
    newDriver: en_newDriver,
    upload: en_upload,
    extract: en_extract,
    documents: en_documents,
    dashboard: en_dashboard,
    drivers: en_drivers,
    driver: en_driver,
    applications: en_applications,
    leave: en_leave,
    planning: en_planning,
    placements: en_placements,
    partners: en_partners,
    fleet: en_fleet,
    hours: en_hours,
    partnerWork: en_partnerWork,
    invoicing: en_invoicing,
    deductions: en_deductions,
    payroll: en_payroll,
    bank: en_bank,
    logs: en_logs,
    settings: en_settings,
    availability: en_availability,
    driverApp: en_driverApp,
    team: en_team,
  },
  nl: {
    common: nl_common,
    nav: nl_nav,
    pages: nl_pages,
    signin: nl_signin,
    auth: nl_auth,
    notify: nl_notify,
    access: nl_access,
    ui: nl_ui,
    table: nl_table,
    newDriver: nl_newDriver,
    upload: nl_upload,
    extract: nl_extract,
    documents: nl_documents,
    dashboard: nl_dashboard,
    drivers: nl_drivers,
    driver: nl_driver,
    applications: nl_applications,
    leave: nl_leave,
    planning: nl_planning,
    placements: nl_placements,
    partners: nl_partners,
    fleet: nl_fleet,
    hours: nl_hours,
    partnerWork: nl_partnerWork,
    invoicing: nl_invoicing,
    deductions: nl_deductions,
    payroll: nl_payroll,
    bank: nl_bank,
    logs: nl_logs,
    settings: nl_settings,
    availability: nl_availability,
    driverApp: nl_driverApp,
    team: nl_team,
  },
};

export type Namespace = keyof (typeof MESSAGES)["en"];
export type Messages<N extends Namespace> = (typeof MESSAGES)["en"][N];
