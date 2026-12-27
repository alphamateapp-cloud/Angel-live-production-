export type LegalPolicyId = 'privacy' | 'account-deletion' | 'child-safety' | 'terms';

export const OFFICIAL_SUPPORT_EMAIL = 'angelliveofficialsk@gmail.com';
export const DEVELOPER_NAME = 'angel live official team';
export const APP_NAME = 'Angel Live';
export const POLICY_EFFECTIVE_DATE = 'December 27, 2026';

export interface PolicySection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  orderedSteps?: string[];
  afterBullets?: string[];
  includeExternalDeletionUrl?: boolean;
}

export interface LegalPolicyDocument {
  id: LegalPolicyId;
  shortTitle: string;
  fullTitle: string;
  subtitle: string;
  routePath: string;
  effectiveDate?: string;
  developer: string;
  application: string;
  sections: PolicySection[];
  closingNote?: string;
}

export function getPublicPolicyUrl(routePath: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${routePath}`;
  }
  return `https://angellive.app${routePath}`;
}

export function getLegalPolicyFromPath(pathname: string): LegalPolicyId | null {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '');
  if (normalized === '/privacy-policy' || normalized === '/privacy') return 'privacy';
  if (normalized === '/account-deletion' || normalized === '/delete-account') {
    return 'account-deletion';
  }
  if (
    normalized === '/child-safety' ||
    normalized === '/children-protection' ||
    normalized === '/child-safety-standards'
  ) {
    return 'child-safety';
  }
  if (normalized === '/terms' || normalized === '/terms-and-conditions') return 'terms';
  return null;
}

export const LEGAL_POLICIES: LegalPolicyDocument[] = [
  {
    id: 'privacy',
    shortTitle: 'Privacy Policy',
    fullTitle: 'ANGEL LIVE – PRIVACY POLICY',
    subtitle: 'How we collect, use, store & protect your data',
    routePath: '/privacy-policy',
    effectiveDate: POLICY_EFFECTIVE_DATE,
    developer: DEVELOPER_NAME,
    application: APP_NAME,
    sections: [
      {
        heading: '1. Introduction',
        paragraphs: [
          'Angel Live respects your privacy and is committed to protecting your personal information. This Privacy Policy explains how we collect, use, store, and share information when you use Angel Live.',
        ],
      },
      {
        heading: '2. Information We Collect',
        paragraphs: ['Depending on the features you use, we may collect:'],
        bullets: [
          'Account information: User ID, username, email address and phone number.',
          'Profile information: Profile photo, biography and other information you choose to provide.',
          'User content: Photos, videos, live streams, comments and messages.',
          'Device information: Device model, operating system, IP address and technical logs.',
          'Camera and microphone data when you use video or live-streaming features.',
          'Transaction information relating to coins, gifts, purchases and withdrawals.',
          'Usage information to improve application performance and security.',
        ],
      },
      {
        heading: '3. How We Use Information',
        paragraphs: ['We use information to:'],
        bullets: [
          'Create and manage user accounts.',
          'Provide live streaming and social communication.',
          'Manage virtual coins and gifts.',
          'Process eligible payments and withdrawals.',
          'Prevent fraud, abuse and unauthorized access.',
          'Investigate reports and enforce community guidelines.',
          'Improve our services and user experience.',
        ],
      },
      {
        heading: '4. Permissions',
        paragraphs: ['The application may request access to:'],
        bullets: [
          'Camera for video and live streaming.',
          'Microphone for audio and live streaming.',
          'Photos and media for profile pictures and uploads.',
          'Notifications for account updates and application alerts.',
        ],
        afterBullets: ['Users can manage permissions through their device settings.'],
      },
      {
        heading: '5. Third-Party Services',
        paragraphs: [
          'Angel Live may use third-party providers for authentication, hosting, databases, live streaming, analytics, crash reporting and payment processing.',
          'These may include services such as Firebase, Cloudflare, Agora or other providers actually integrated into the application.',
          'Information shared with providers is limited to what is necessary for their services and applicable agreements.',
        ],
      },
      {
        heading: '6. Data Security',
        paragraphs: [
          'We use reasonable security measures to protect user information against unauthorized access, misuse, loss or disclosure.',
        ],
      },
      {
        heading: '7. Data Retention',
        paragraphs: [
          'We retain information only as long as necessary for providing services, legal compliance, security and fraud prevention.',
        ],
      },
      {
        heading: '8. Account Deletion',
        paragraphs: ['Users can request permanent account deletion:'],
        bullets: [
          'Through the in-app Account Settings.',
          'Through our external account deletion webpage.',
          'By contacting our official support email.',
        ],
        afterBullets: [
          'Associated personal data will be deleted, subject to legally required or otherwise permitted retention.',
        ],
      },
      {
        heading: "9. Children's Privacy",
        paragraphs: [
          'Angel Live is intended for adults aged 18 and above. Children under 18 are not permitted to use the application.',
          'We prohibit child sexual abuse and exploitation and take appropriate action against violations.',
        ],
      },
      {
        heading: '10. User Rights',
        paragraphs: [
          'Users may contact us to request access to, correction of or deletion of their personal information, subject to applicable laws.',
        ],
      },
      {
        heading: '11. Policy Changes',
        paragraphs: [
          'We may update this policy when necessary. Updated versions will be published on our official website.',
        ],
      },
      {
        heading: '12. Contact Information',
        bullets: [
          `Developer: ${DEVELOPER_NAME}`,
          `Application: ${APP_NAME}`,
          `Official Email: ${OFFICIAL_SUPPORT_EMAIL}`,
        ],
      },
    ],
  },
  {
    id: 'account-deletion',
    shortTitle: 'Account Deletion',
    fullTitle: 'ANGEL LIVE – ACCOUNT DELETION POLICY',
    subtitle: '15-day permanent deletion & recovery process',
    routePath: '/account-deletion',
    effectiveDate: POLICY_EFFECTIVE_DATE,
    developer: DEVELOPER_NAME,
    application: APP_NAME,
    sections: [
      {
        heading: '1. Introduction',
        paragraphs: [
          'Angel Live provides users with the ability to request permanent deletion of their accounts and associated personal information.',
        ],
      },
      {
        heading: '2. In-App Account Deletion',
        paragraphs: ['To delete your account:'],
        orderedSteps: [
          'Open Angel Live.',
          'Go to your Profile.',
          'Open Settings.',
          'Select Account Settings or Account Security.',
          'Select Delete Account.',
          'Read the deletion notice.',
          'Confirm your deletion request.',
        ],
      },
      {
        heading: '3. External Account Deletion',
        paragraphs: [
          'Users who have uninstalled Angel Live can request account deletion without reinstalling the application.',
          `Email: ${OFFICIAL_SUPPORT_EMAIL}`,
          'Subject: Angel Live Account Deletion Request',
          'Please provide:',
        ],
        bullets: [
          'Your Angel Live User ID.',
          'Registered email or phone number.',
          'A request confirming that you want your account permanently deleted.',
        ],
        afterBullets: ['Account ownership may be verified before processing.'],
        includeExternalDeletionUrl: true,
      },
      {
        heading: '4. Information Deleted',
        paragraphs: [
          'Upon a verified deletion request, we will delete or anonymize applicable information, including:',
        ],
        bullets: [
          'User account and login information.',
          'Profile information and profile pictures.',
          'Personal information associated with the account.',
          'User-generated content associated with the account, where applicable.',
          'Other account-related personal information.',
        ],
      },
      {
        heading: '5. Information That May Be Retained',
        paragraphs: ['Some records may be retained where necessary for:'],
        bullets: [
          'Legal and regulatory compliance.',
          'Financial transaction records.',
          'Fraud prevention and security investigations.',
          'Resolving disputes or enforcing legal rights.',
        ],
        afterBullets: [
          'Such information will be retained only as necessary and protected appropriately.',
        ],
      },
      {
        heading: '6. Processing Time',
        paragraphs: [
          'We aim to process verified deletion requests within 15 days.',
          'If additional time is legally necessary, we will communicate the reason where appropriate.',
        ],
      },
      {
        heading: '7. Important Notice',
        paragraphs: [
          'Account deletion is permanent and may result in the loss of profile information, account history, virtual items and access to application features.',
          'Uninstalling the application does not automatically delete an account.',
        ],
      },
      {
        heading: '8. Contact',
        bullets: [
          `Developer: ${DEVELOPER_NAME}`,
          `Email: ${OFFICIAL_SUPPORT_EMAIL}`,
          `Application: ${APP_NAME}`,
        ],
      },
    ],
  },
  {
    id: 'child-safety',
    shortTitle: 'Child Safety',
    fullTitle: 'ANGEL LIVE – CHILD SAFETY & PROTECTION STANDARDS',
    subtitle: '18+ only · Zero tolerance for CSAE & CSAM',
    routePath: '/child-safety',
    effectiveDate: POLICY_EFFECTIVE_DATE,
    developer: DEVELOPER_NAME,
    application: APP_NAME,
    sections: [
      {
        heading: '1. Our Commitment',
        paragraphs: [
          'Angel Live is committed to protecting children from child sexual abuse and exploitation (CSAE).',
          'We maintain zero tolerance for child sexual abuse material (CSAM), child exploitation, grooming and any activity that places children at risk.',
        ],
      },
      {
        heading: '2. Age Restriction',
        paragraphs: [
          'Angel Live is intended exclusively for adults aged 18 and above.',
          'Individuals under 18 are prohibited from:',
        ],
        bullets: [
          'Creating accounts.',
          'Participating in live streaming.',
          'Using messaging and social interaction features.',
          'Uploading or sharing content.',
        ],
      },
      {
        heading: '3. Prohibited Content and Activities',
        paragraphs: ['The following are strictly prohibited:'],
        bullets: [
          'Child sexual abuse material (CSAM).',
          'Sexual exploitation of minors.',
          'Grooming or inappropriate communication with minors.',
          'Sexualized content involving children.',
          'Sextortion or blackmail involving minors.',
          'Human trafficking or exploitation of children.',
          'Soliciting or distributing content that endangers children.',
        ],
      },
      {
        heading: '4. Reporting Mechanism',
        paragraphs: [
          'Users can report suspicious accounts, live streams, videos, messages and other prohibited content using the reporting features available in Angel Live.',
          'Users may also contact our Child Safety Team:',
          `Email: ${OFFICIAL_SUPPORT_EMAIL}`,
          'Reports involving child safety are treated as a priority.',
        ],
      },
      {
        heading: '5. Content Moderation and Enforcement',
        paragraphs: ['Angel Live will take appropriate action, which may include:'],
        bullets: [
          'Removing prohibited content.',
          'Suspending or permanently terminating violating accounts.',
          'Restricting live streaming and messaging.',
          'Investigating reported activities.',
          'Preserving relevant evidence where legally appropriate.',
          'Reporting confirmed CSAM to the appropriate legal authorities or designated child protection reporting organizations.',
        ],
      },
      {
        heading: '6. Blocking and User Protection',
        paragraphs: [
          'Users should have access to blocking and reporting tools to prevent unwanted contact and abusive interactions.',
        ],
      },
      {
        heading: '7. Cooperation with Law Enforcement',
        paragraphs: [
          'Angel Live will cooperate with relevant law enforcement agencies and child protection organizations in accordance with applicable laws.',
        ],
      },
      {
        heading: '8. Child Safety Point of Contact',
        bullets: [
          `Organization: ${DEVELOPER_NAME}`,
          `Application: ${APP_NAME}`,
          'Designated Contact: Angel Live Child Safety Team',
          `Official Email: ${OFFICIAL_SUPPORT_EMAIL}`,
        ],
        afterBullets: [
          'This contact is responsible for receiving child safety concerns and relevant communications from Google Play.',
        ],
      },
      {
        heading: '9. Compliance',
        paragraphs: ['Angel Live commits to:'],
        bullets: [
          'Maintaining publicly accessible Child Safety Standards.',
          'Providing an in-app reporting and feedback mechanism.',
          'Taking appropriate action against CSAM.',
          'Complying with applicable child safety laws.',
          'Maintaining a designated Child Safety Point of Contact.',
        ],
      },
      {
        heading: '10. Updates',
        paragraphs: [
          'These standards may be updated to improve child protection and comply with applicable laws and platform policies.',
        ],
      },
    ],
    closingNote: 'Zero tolerance for child sexual abuse and exploitation.',
  },
  {
    id: 'terms',
    shortTitle: 'Terms & Conditions',
    fullTitle: 'ANGEL LIVE – TERMS & CONDITIONS',
    subtitle: 'Platform rules, virtual coins, withdrawals & conduct',
    routePath: '/terms',
    effectiveDate: POLICY_EFFECTIVE_DATE,
    developer: DEVELOPER_NAME,
    application: APP_NAME,
    sections: [
      {
        heading: '1. Acceptance of Terms',
        paragraphs: [
          'By downloading, registering or using Angel Live, you agree to these Terms & Conditions.',
        ],
      },
      {
        heading: '2. Eligibility',
        paragraphs: [
          'Angel Live is intended for individuals aged 18 and above.',
          "Users must provide accurate information and must not use another person's identity without authorization.",
        ],
      },
      {
        heading: '3. User Accounts',
        paragraphs: ['Users are responsible for:'],
        bullets: [
          'Maintaining account security.',
          'Keeping login credentials confidential.',
          'Providing accurate information.',
          'Reporting unauthorized access.',
          'Following application rules.',
        ],
        afterBullets: ['Account sharing, selling or unauthorized transfer is prohibited.'],
      },
      {
        heading: '4. Live Streaming and User Content',
        paragraphs: [
          'Users are responsible for all content they upload, broadcast, share or transmit.',
          'The following are prohibited:',
        ],
        bullets: [
          'Nudity and sexually explicit content.',
          'Child exploitation and abuse.',
          'Harassment and bullying.',
          'Threats and hate speech.',
          'Fraud and impersonation.',
          'Illegal activities.',
          'Copyright infringement.',
          'Harmful or abusive content.',
        ],
        afterBullets: ['Angel Live may remove prohibited content and take enforcement action.'],
      },
      {
        heading: '5. Virtual Coins and Gifts',
        paragraphs: [
          'Angel Live may offer virtual coins, gifts, rewards and digital items.',
        ],
        bullets: [
          'Virtual coins are digital items used within Angel Live.',
          'Virtual coins are not legal tender or bank deposits.',
          'Coins and gifts are subject to application rules.',
          'Refunds are subject to applicable laws and payment provider policies.',
          'Unauthorized transfers and fraudulent transactions are prohibited.',
          'Cash withdrawal is available only through officially supported features and applicable eligibility requirements.',
        ],
      },
      {
        heading: '6. Withdrawals and Payments',
        paragraphs: [
          'Where supported, withdrawals may require identity verification, account eligibility and compliance with applicable payment rules.',
          'Minimum withdrawal amounts, processing requirements and fees, if any, will be disclosed through the relevant application features.',
        ],
      },
      {
        heading: '7. Prohibited Activities',
        paragraphs: ['Users must not:'],
        bullets: [
          'Manipulate coins, gifts or rewards.',
          'Exploit application bugs.',
          'Use fraudulent payment methods.',
          'Harass or threaten other users.',
          'Distribute malicious links or software.',
          'Attempt unauthorized access to servers or accounts.',
          'Circumvent account suspensions.',
          'Abuse reporting systems.',
        ],
      },
      {
        heading: '8. Reporting and Blocking',
        paragraphs: [
          'Users can report inappropriate content and block other users using available application features.',
          'Angel Live may investigate reports and take appropriate action.',
        ],
      },
      {
        heading: '9. Account Suspension and Termination',
        paragraphs: [
          'Angel Live may restrict, suspend or terminate accounts that violate these Terms, Child Safety Standards or applicable laws.',
          'Users may request permanent account deletion through the designated deletion process.',
        ],
      },
      {
        heading: '10. Privacy',
        paragraphs: ['Your use of Angel Live is also governed by our Privacy Policy.'],
      },
      {
        heading: '11. Service Availability',
        paragraphs: [
          'We aim to provide reliable services but do not guarantee uninterrupted availability.',
          'We may update, maintain or modify application features when necessary.',
        ],
      },
      {
        heading: '12. Intellectual Property',
        paragraphs: [
          'Angel Live branding, logos, software, designs and proprietary materials may not be copied or distributed without authorization.',
        ],
      },
      {
        heading: '13. Limitation of Liability',
        paragraphs: [
          'To the extent permitted by applicable law, Angel Live is not responsible for unauthorized user conduct, service interruptions or losses arising from misuse of the application.',
          'Nothing in these Terms excludes liability that cannot legally be excluded.',
        ],
      },
      {
        heading: '14. Changes to Terms',
        paragraphs: [
          'We may update these Terms when necessary. Updated versions will be published on our official website.',
        ],
      },
      {
        heading: '15. Contact Information',
        bullets: [
          `Application: ${APP_NAME}`,
          `Developer: ${DEVELOPER_NAME}`,
          `Official Support Email: ${OFFICIAL_SUPPORT_EMAIL}`,
        ],
      },
    ],
    closingNote: 'By using Angel Live, you agree to these Terms & Conditions.',
  },
];

export function getLegalPolicyById(id: LegalPolicyId): LegalPolicyDocument {
  return LEGAL_POLICIES.find((p) => p.id === id) || LEGAL_POLICIES[0];
}
