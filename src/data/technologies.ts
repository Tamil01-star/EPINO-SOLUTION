import { TechnologyCategory } from '../types/project';

export const TECHNOLOGY_CATEGORIES: TechnologyCategory[] = [
  {
    id: 'frontend',
    title: 'Frontend Engineering',
    subtitle:
      'Modern component-driven interfaces, typed JavaScript, and responsive styling verified across EPINO web deployments.',
    items: [
      {
        name: 'React',
        role: 'Component architecture & single-page applications',
        verifiedIn: [
          'JARVIS AI',
          'Students Test Portal',
          'SMARTBUS+',
          'GATE Preparation Site',
          'CORE Interview Preparation',
          'SkillRise 100',
        ],
      },
      {
        name: 'TypeScript',
        role: 'Static type safety & scalable codebases',
        verifiedIn: [
          'JARVIS AI',
          'Personal Vault',
          'SMARTBUS+',
          'Self Configure Protocol',
          'GATE Preparation Site',
          'SkillRise 100',
        ],
      },
      {
        name: 'Tailwind CSS',
        role: 'Utility-first responsive design systems',
        verifiedIn: [
          'SMARTBUS+',
          'C Programming Assessment',
          'Self Configure Protocol',
          'GATE Preparation Site',
          'CORE Interview Preparation',
          'SkillRise 100',
        ],
      },
      {
        name: 'JavaScript (ES6+)',
        role: 'Interactive client logic & PWA scripting',
        verifiedIn: [
          'My Portfolio',
          'Engineering Notes Library',
          'ECE Career Hub',
          'Aptitude Formulae Bank',
          'IoT Fire Detection Suite',
        ],
      },
      {
        name: 'HTML5 & CSS3',
        role: 'Semantic markup, responsive grids & print/PWA styling',
        verifiedIn: [
          'My Portfolio',
          'ECE Career Hub',
          'Aptitude Formulae Bank',
          'IoT Fire Detection Suite',
        ],
      },
      {
        name: 'Vite & Framer Motion',
        role: 'Fast build tooling & subtle interface transitions',
        verifiedIn: [
          'JARVIS AI',
          'Students Test Portal',
          'Self Configure Protocol',
          'C Programming Assessment',
        ],
      },
    ],
  },
  {
    id: 'backend',
    title: 'Backend & APIs',
    subtitle:
      'Server-side logic, authentication middleware, and API endpoints powering full-stack applications.',
    items: [
      {
        name: 'Node.js & Express',
        role: 'REST API servers, security middleware & backend routing',
        verifiedIn: [
          'JARVIS AI',
          'Students Test Portal',
          'Engineering Notes Library',
          'SkillRise 100',
        ],
      },
      {
        name: 'REST APIs & JWT Auth',
        role: 'Stateless token authentication & structured JSON contracts',
        verifiedIn: [
          'Students Test Portal',
          'IoT Fire Detection Suite',
          'Personal Vault',
        ],
      },
      {
        name: 'Python',
        role: 'Signal analysis & protocol processing utilities',
        verifiedIn: ['Self Configure Protocol'],
      },
      {
        name: 'AES-256-GCM Cryptography',
        role: 'Client-side credential & document encryption',
        verifiedIn: ['Personal Vault'],
      },
    ],
  },
  {
    id: 'database-cloud',
    title: 'Database & Cloud',
    subtitle:
      'Relational databases, real-time cloud backends, and edge/static hosting platforms used in production.',
    items: [
      {
        name: 'PostgreSQL / Neon',
        role: 'Relational persistence for exams, telemetry & skill analytics',
        verifiedIn: [
          'Students Test Portal',
          'IoT Fire Detection Suite',
          'Self Configure Protocol',
          'SkillRise 100',
          'ECE Career Hub',
        ],
      },
      {
        name: 'Firebase',
        role: 'Real-time cloud synchronization & Google authentication',
        verifiedIn: ['SMARTBUS+', 'JARVIS AI'],
      },
      {
        name: 'Supabase',
        role: 'Managed Postgres & application data services',
        verifiedIn: ['CORE Interview Preparation'],
      },
      {
        name: 'Vercel & GitHub Pages',
        role: 'Automated CI/CD & global web deployment',
        verifiedIn: [
          'All 13 live web deployments',
          'C Programming Assessment (GitHub Pages)',
        ],
      },
    ],
  },
  {
    id: 'hardware-embedded',
    title: 'Hardware & Embedded IoT',
    subtitle:
      'Microcontroller firmware, sensor telemetry, and wireless networking integrated directly with web dashboards.',
    items: [
      {
        name: 'ESP32 & ESP-IDF',
        role: 'Wi-Fi NAT repeaters, IoT telemetry nodes & hardware bridges',
        verifiedIn: [
          'SMARTBUS+',
          'IoT Fire Detection Suite',
          'Self Configure Protocol',
          'ESP32 Wi-Fi Range Extender',
        ],
      },
      {
        name: 'Arduino & C / C++',
        role: 'Embedded firmware for sensors, RFID & piezoelectric harvesting',
        verifiedIn: [
          'SMARTBUS+',
          'Footstep Energy Generation System',
          'ESP32 Wi-Fi Range Extender',
          'Self Configure Protocol',
        ],
      },
      {
        name: 'RFID (MFRC522) & Sensors',
        role: 'Contactless transit authentication, flame/smoke & piezo sensing',
        verifiedIn: [
          'SMARTBUS+',
          'IoT Fire Detection Suite',
          'Footstep Energy Generation System',
        ],
      },
      {
        name: 'IoT Telemetry & Protocols',
        role: 'UART, I2C, SPI protocol decoding & real-time cloud telemetry',
        verifiedIn: [
          'Self Configure Protocol',
          'IoT Fire Detection Suite',
          'SMARTBUS+',
        ],
      },
    ],
  },
];
