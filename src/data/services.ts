import { ServiceItem } from '../types/project';

export const SERVICES: ServiceItem[] = [
  {
    id: 'website-development',
    title: 'Website Development',
    shortSummary:
      'Corporate, institutional, and brand websites engineered for speed, clarity, and cross-device responsiveness.',
    description:
      'We build fast, accessible, SEO-ready corporate and informational websites tailored to establish credibility and present your products or services clearly across desktop and mobile devices.',
    deliverables: [
      'Responsive multi-page architecture',
      'SEO-structured semantic markup',
      'Fast static & edge deployment',
      'Clean corporate typography & layout systems',
    ],
    iconName: 'Globe',
  },
  {
    id: 'full-stack-development',
    title: 'Full-Stack Development',
    shortSummary:
      'End-to-end systems integrating modern React frontends with Node.js, PostgreSQL, and cloud authentication.',
    description:
      'From database schema design and REST APIs to interactive client interfaces, we deliver cohesive full-stack applications built on TypeScript, React, Node.js, Express, PostgreSQL, and Firebase.',
    deliverables: [
      'PostgreSQL / Supabase / Firebase data models',
      'JWT & role-based authentication flows',
      'RESTful backend APIs & validation',
      'Production environment configuration',
    ],
    iconName: 'Layers',
  },
  {
    id: 'web-application-development',
    title: 'Web Application Development',
    shortSummary:
      'Interactive, browser-based software tools, portals, and Progressive Web Apps with smooth state management.',
    description:
      'We engineer rich single-page and multi-view web applications—ranging from encrypted personal vaults to installable PWAs—focusing on predictable state, clean UX, and offline-friendly patterns.',
    deliverables: [
      'Modular React + TypeScript architecture',
      'Installable Progressive Web App (PWA) support',
      'Search, filtering & structured data views',
      'Client-side & server-side input validation',
    ],
    iconName: 'AppWindow',
  },
  {
    id: 'ai-application-development',
    title: 'AI Application Development',
    shortSummary:
      'Intelligent conversational interfaces, guided training assistants, and AI-assisted diagnostic workflows.',
    description:
      'We integrate practical AI capabilities into usable web interfaces, including conversational assistants, AI-guided interview and communication practice studios, and automated telemetry classification.',
    deliverables: [
      'Conversational & prompt-driven interfaces',
      'AI-guided skill & assessment workflows',
      'Session persistence & user history',
      'Secure backend API proxying for keys',
    ],
    iconName: 'Bot',
  },
  {
    id: 'dashboard-development',
    title: 'Dashboard Development',
    shortSummary:
      'Operational, telemetry, and management dashboards presenting live metrics, charts, and actionable controls.',
    description:
      'Whether monitoring ESP32 IoT sensor streams, analyzing digital hardware protocols, or managing internal project catalogs, we build clean light-mode dashboards with clear data visualization.',
    deliverables: [
      'Interactive charts & time-series telemetry',
      'Real-time status & alert indicators',
      'Role-protected administrative panels',
      'Exportable & filterable data tables',
    ],
    iconName: 'LayoutDashboard',
  },
  {
    id: 'educational-platforms',
    title: 'Educational Platforms',
    shortSummary:
      'Assessment portals, structured exam prep hubs, question banks, and academic resource libraries.',
    description:
      'Proven across multiple live learning systems, we build structured academic platforms supporting timed tests, syllabus hierarchies, code walkthroughs, formula banks, and revision trackers.',
    deliverables: [
      'Exam portals & automated quiz workflows',
      'Structured syllabus & notes navigation',
      'Syntax-highlighted code & dry-run views',
      'Bookmarking & progress tracking',
    ],
    iconName: 'GraduationCap',
  },
  {
    id: 'business-automation',
    title: 'Business Automation',
    shortSummary:
      'Digital workflows that replace manual tracking—from automated fare collection to structured inquiry pipelines.',
    description:
      'We streamline repetitive operational processes by connecting digital forms, payment/wallet logic, automated notifications, and cloud databases into dependable self-service systems.',
    deliverables: [
      'Automated booking & transaction flows',
      'Hardware-to-cloud RFID/IoT sync',
      'Structured lead & inquiry routing',
      'Audit logs & status reporting',
    ],
    iconName: 'Workflow',
  },
  {
    id: 'ui-ux-design',
    title: 'UI/UX Design',
    shortSummary:
      'Clean, corporate light-theme interface systems prioritized for readability, hierarchy, and zero clutter.',
    description:
      'We craft structured user interfaces grounded in clear typography, accessible contrast, consistent spacing, and purposeful interactions so users complete tasks effortlessly.',
    deliverables: [
      'Design systems & component tokens',
      'Information architecture & user flows',
      'Responsive desktop-to-mobile layouts',
      'Interactive prototypes & usability refinement',
    ],
    iconName: 'Palette',
  },
  {
    id: 'custom-software-solutions',
    title: 'Custom Software Solutions',
    shortSummary:
      'Tailored software bridging web platforms, embedded hardware, and specialized domain requirements.',
    description:
      'When off-the-shelf tools do not fit, EPINO builds custom software—from logic analyzer web interfaces and ESP32/Arduino firmware bridges to encrypted digital vaults.',
    deliverables: [
      'Domain-specific engineering software',
      'Embedded firmware & web bridge integration',
      'Client-side encryption & security tooling',
      'Technical documentation & handoff',
    ],
    iconName: 'Code2',
  },
];
