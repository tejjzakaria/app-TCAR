/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// Name and place pools for the staging demo data. Every person is made up:
// first and last names are combined at random.

export type Nationality = {
  key: string;
  label: string;
  eu: boolean;
  weight: number;
  languages: string;
  first: string[];
  last: string[];
  prefixes?: string[];
};

export const NATIONALITIES: Nationality[] = [
  {
    key: "NL",
    label: "Dutch",
    eu: true,
    weight: 30,
    languages: "Dutch, English",
    first: ["Daan", "Sem", "Lucas", "Milan", "Levi", "Bram", "Thijs", "Jesse", "Ruben", "Niels", "Sanne", "Lotte", "Femke", "Iris", "Joost", "Rick", "Kevin", "Dennis", "Mark", "Tim", "Stefan", "Jeroen", "Wouter", "Koen", "Lars", "Mees", "Anouk", "Demi", "Robin", "Jasper"],
    last: ["Bakker", "Visser", "Smit", "Meijer", "Mulder", "Bos", "Vos", "Peters", "Hendriks", "Dekker", "Brouwer", "Kok", "Jacobs", "Vermeulen", "Willems", "Schouten", "Kuipers", "Hoekstra", "Postma", "Koster", "Prins", "Huisman", "Wolters", "Boer", "Berg", "Dijk", "Veen", "Leeuwen", "Heuvel", "Linden"],
    prefixes: ["van", "de", "van der", "van den", "van de"],
  },
  {
    key: "MA",
    label: "Dutch",
    eu: true,
    weight: 10,
    languages: "Dutch, Arabic, English",
    first: ["Mohamed", "Youssef", "Ayoub", "Bilal", "Hamza", "Ilias", "Mehdi", "Soufiane", "Anas", "Nordin", "Karim", "Rachid", "Samir", "Yassine", "Omar", "Imane", "Salma", "Nadia"],
    last: ["Amrani", "Bouzid", "Haddou", "Ouali", "Tahiri", "Azzouzi", "Benali", "Chaouki", "Ziani", "Maalouf", "Idrissi", "Boukhari", "Ait Said", "Hamdaoui"],
    prefixes: ["el"],
  },
  {
    key: "PL",
    label: "Polish",
    eu: true,
    weight: 20,
    languages: "Polish, English",
    first: ["Piotr", "Krzysztof", "Tomasz", "Marcin", "Michał", "Paweł", "Łukasz", "Kamil", "Mateusz", "Jakub", "Grzegorz", "Adrian", "Dawid", "Rafał", "Szymon", "Agnieszka", "Magdalena"],
    last: ["Kowalski", "Nowak", "Wiśniewski", "Wójcik", "Kamiński", "Lewandowski", "Zieliński", "Szymański", "Woźniak", "Dąbrowski", "Kozłowski", "Jankowski", "Mazur", "Krawczyk", "Piotrowski", "Grabowski"],
  },
  {
    key: "RO",
    label: "Romanian",
    eu: true,
    weight: 12,
    languages: "Romanian, English",
    first: ["Andrei", "Alexandru", "Ionuț", "Mihai", "Cristian", "Florin", "Gabriel", "Marius", "Adrian", "Bogdan", "Ciprian", "Vlad", "Elena", "Ioana"],
    last: ["Popescu", "Ionescu", "Popa", "Dumitru", "Stoica", "Gheorghe", "Matei", "Constantin", "Rusu", "Munteanu", "Moldovan", "Lungu", "Ciobanu", "Toma"],
  },
  {
    key: "BG",
    label: "Bulgarian",
    eu: true,
    weight: 5,
    languages: "Bulgarian, English",
    first: ["Georgi", "Dimitar", "Ivan", "Nikolay", "Hristo", "Stoyan", "Kaloyan", "Petar"],
    last: ["Petrov", "Ivanov", "Georgiev", "Dimitrov", "Nikolov", "Stoyanov", "Todorov", "Kolev"],
  },
  {
    key: "PT",
    label: "Portuguese",
    eu: true,
    weight: 5,
    languages: "Portuguese, English",
    first: ["João", "Tiago", "Rui", "Bruno", "Nuno", "Diogo", "Ricardo", "Pedro"],
    last: ["Silva", "Santos", "Ferreira", "Pereira", "Costa", "Rodrigues", "Martins", "Sousa"],
  },
  {
    key: "TR",
    label: "Turkish",
    eu: false,
    weight: 6,
    languages: "Turkish, Dutch",
    first: ["Emre", "Burak", "Mert", "Can", "Kerem", "Oğuz", "Serkan", "Volkan", "Ayşe", "Elif"],
    last: ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Aydın", "Öztürk", "Arslan", "Doğan"],
  },
  {
    key: "UA",
    label: "Ukrainian",
    eu: false,
    weight: 6,
    languages: "Ukrainian, Russian, English",
    first: ["Oleksandr", "Dmytro", "Andriy", "Serhiy", "Vitaliy", "Yuriy", "Bohdan", "Olena"],
    last: ["Shevchenko", "Kovalenko", "Bondarenko", "Tkachenko", "Kravchenko", "Oliynyk", "Melnyk", "Lysenko"],
  },
  {
    key: "SY",
    label: "Syrian",
    eu: false,
    weight: 3,
    languages: "Arabic, English, Dutch",
    first: ["Ahmad", "Khaled", "Mahmoud", "Rami", "Tarek", "Fadi"],
    last: ["Haddad", "Khalil", "Nasser", "Saleh", "Darwish", "Hamwi"],
  },
  {
    key: "ER",
    label: "Eritrean",
    eu: false,
    weight: 3,
    languages: "Tigrinya, English",
    first: ["Yonas", "Filmon", "Habtom", "Samuel", "Robel", "Kibrom"],
    last: ["Tesfay", "Ghebre", "Haile", "Berhe", "Kidane", "Mebrahtu"],
  },
];

export const STREETS = ["Lindenlaan", "Kastanjestraat", "Molenweg", "Havenkade", "Dorpsstraat", "Beukenhof", "Sluisweg", "Vlietstraat", "Polderweg", "Merelstraat", "Zuiderdiep", "Weidelaan", "Esdoornplein", "Zeilmakerstraat", "Parkweg", "Rietkraag", "Bloemgracht", "Oeverpad"];

export const CITIES: { city: string; postcode: [number, number] }[] = [
  { city: "Amsterdam", postcode: [1011, 1109] },
  { city: "Almere", postcode: [1311, 1363] },
  { city: "Zaandam", postcode: [1501, 1509] },
  { city: "Haarlem", postcode: [2011, 2037] },
  { city: "Hoofddorp", postcode: [2131, 2135] },
  { city: "Utrecht", postcode: [3511, 3585] },
  { city: "Nieuwegein", postcode: [3430, 3439] },
  { city: "Diemen", postcode: [1111, 1113] },
  { city: "Purmerend", postcode: [1441, 1448] },
  { city: "Lelystad", postcode: [8211, 8245] },
];

export const RELATIONS = ["Partner", "Mother", "Father", "Brother", "Sister", "Friend", "Wife", "Husband"];

export const APPLICATION_SOURCES = ["Website", "Website", "Website", "Referral", "Referral", "Walk-in", "Indeed", "Facebook"];
