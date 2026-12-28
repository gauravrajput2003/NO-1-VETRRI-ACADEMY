/**
 * ALL student-facing text for the notes store lives in this file.
 *
 * Writing rules (please keep them when you edit):
 *  - Plain English, about Class 7 level. Sentences under 15 words. Short words.
 *  - No Hindi or slang, no idioms or metaphors, no promises of marks or results.
 *  - No price or amount on the store pages. The amount appears only at payment.
 *  - Use "formulas", "practice", "board" (CBSE or Matriculation), "after we confirm your payment".
 *
 * Tamil can be added later as a second object with the same keys, chosen in one place.
 * Anything written as a function takes the value it needs, for example (n) => `Class ${n} notes`.
 */

import { CLASS_12_ENABLED } from './notesConfig';

// While Class 12 is switched off (notesConfig.js) the student pages talk about Class 10 only.
const WHO = CLASS_12_ENABLED ? 'Class 10 and Class 12' : 'Class 10';

// The buy button label. Change it here and every buy button on the notes pages changes.
const BUY = 'Buy E-book';
const BOOK_TITLES = {
  cbse: '10th CBSE Mathematics e-book',
  matric: '10th Matriculation Maths e-book',
};

export const ebookTitle = (classLevel, edition) => Number(classLevel) === 10 ? BOOK_TITLES[edition] : `Class ${classLevel} e-book`;

export const COPY = {
  buy: { label: BUY },

  brand: { tagline: 'LEARN WITH CLARITY · SINCE 2003' },

  nav: { notes: 'Notes', sample: 'Free sample', how: 'How it works', faq: 'FAQ', login: 'Log in', myNotes: 'My Notes' },

  // ── Landing: hero ──────────────────────────────────────────────────────────
  hero: {
    eyebrow: 'NO.1 VETTRI ACADEMY',
    h1: [BOOK_TITLES.cbse, BOOK_TITLES.matric],
    sub: 'Revise chapter by chapter with mind maps, worked examples and practice questions.',
    sample: 'Try free sample',
    download: (size) => `Download PDF (${size})`,
    helper: 'Free. No sign-up. Opens right away.',
    chips: ['Chapter summaries and important formulas', 'Solved examples and practice questions', 'Pay by UPI. Read after we confirm your payment.'],
    imageAlt: 'No.1 Vettri board exam notes guide cover',
    badgeTop: CLASS_12_ENABLED ? ['10', '12'] : ['10'],
    badgeSmall: 'LEARN · SOLVE · PRACTICE',
  },

  // ── Landing: "What is this?" strip (icon names are mapped in NotesStore.jsx) ──
  what: {
    ariaLabel: 'What is this?',
    items: [
      { icon: 'users', title: 'Who is it for?', text: `Students of ${WHO} (CBSE and Matriculation).` },
      { icon: 'book', title: 'What do you get?', text: 'The Mathematics e-book for your board, ready to read on your phone.' },
      { icon: 'card', title: 'How do you pay?', text: 'Pay with any UPI app. Send us the payment screenshot.' },
      { icon: 'clock', title: 'When can you read?', text: 'As soon as we confirm your payment.' },
    ],
    usually: (time) => ` Usually ${time}.`, // added to the last item only when "verificationTime" is set in Settings
  },

  strip: ['LEARN THE LESSON', 'SEE THE SOLUTION', 'PRACTICE WELL'],

  // ── Landing: what is inside ────────────────────────────────────────────────
  inside: {
    eyebrow10: 'CLASS 10 MATHS NOTES',
    eyebrowOther: 'YOUR NOTES',
    titleStart: "What's inside",
    titleAccent: 'your notes',
    sub: 'Everything you need to revise, in one place.',
    // Real contents of the Class 10 Maths guide (examples, exercises and solutions, MCQs, practice and previous-year questions).
    class10: [
      { icon: 'network', title: 'Mind maps', text: 'One-page summary of each chapter.' },
      { icon: 'sigma', title: 'Important formulas', text: 'All the formulas you need, ready to revise.' },
      { icon: 'list', title: 'Solved examples', text: 'Step-by-step answers, so you learn the method.' },
      { icon: 'clipboard', title: 'Exercise solutions', text: 'Check how to write the full answer.' },
      { icon: 'target', title: 'MCQs and practice questions', text: 'Practice before the exam.' },
      { icon: 'history', title: 'Previous-year style questions', text: 'See the kind of questions asked in exams.' },
    ],
    // Kept general on purpose: confirm the real contents for other subjects before making this more specific.
    other: [
      { icon: 'sigma', title: 'Important points and formulas', text: 'Revise the key points quickly.' },
      { icon: 'list', title: 'Solved examples', text: 'Step-by-step answers, so you learn the method.' },
      { icon: 'target', title: 'Practice questions', text: 'Practice before the exam.' },
    ],
  },

  // ── Landing: store ─────────────────────────────────────────────────────────
  store: {
    eyebrow: 'THE NOTES STORE',
    titleLine1: 'Choose your',
    titleLine2: 'Mathematics e-book.',
    classLabel: 'Choose your class',
    boardLabel: 'Choose your board',
    subjectLabel: 'Filter by subject',
    boards: { all: 'All', cbse: 'CBSE', matric: 'Matriculation' },
    boardNames: { cbse: 'CBSE', matric: 'Matriculation', both: 'All boards' },
    allSubjects: 'Show everything',
    banner: {
      title: 'Pay with UPI',
      text: 'Read or download your e-book from My Notes after we confirm your payment.',
    },
    badgeLocked: 'Opens after payment',
    badgeOpen: 'Open',
    badgeSample: 'FREE SAMPLE. Read now.',
    readSample: 'Try free sample',
    readNow: 'Read now',
    pages: (n) => `${n} pages`,
    cardMeta: (subject, level, board) => `${subject} · Class ${level} · ${board}`,
    cover: (title) => `Cover of ${title}`,
    loading: 'Loading notes',
    loadErrorTitle: 'We could not load the notes',
    loadErrorText: 'Please check your internet and try again.',
    tryAgain: 'Try again',
    comingSoonTitle: (n) => `Class ${n} notes are coming soon`,
    comingSoonText: 'Message us on WhatsApp and we will tell you when they are ready.',
    noSubjectTitle: 'No notes for this subject yet',
    noSubjectText: 'Please choose another subject, or ask us on WhatsApp.',
  },

  // ── Landing: why choose ────────────────────────────────────────────────────
  value: {
    eyebrow: 'WHY CHOOSE THESE NOTES',
    titleLine1: 'One e-book.',
    titleLine2: 'For your board.',
    lines: [
      'Read on your phone, any time, as many times as you like',
      'Made with teachers. Vettri Academy, since 2003.',
    ],
    priceNote: 'Very affordable price. You will see the amount only at payment.',
    compareAria: 'Compare notes',
    bad: { title: 'Notes from random websites', text: 'Mixed up, not checked' },
    good: { title: 'Vettri notes', text: 'Organised by subject, made with teachers' },
  },

  // ── Landing: how it works ──────────────────────────────────────────────────
  how: {
    eyebrow: 'HOW IT WORKS',
    titleLine1: 'Three easy steps',
    titleLine2: 'to start reading.',
    steps: [
      { icon: 'card', title: 'Pay with a UPI app', text: 'Scan the QR code or tap Open in UPI app.' },
      { icon: 'upload', title: 'Send the payment screenshot', text: 'It takes less than a minute.' },
      { icon: 'badge', title: 'Start reading', text: 'After we confirm your payment, your E-book opens in your account.' },
    ],
    usually: (time) => ` Usually ${time}.`,
  },

  trust: [
    { icon: 'shield', title: 'Since 2003', text: 'Teaching students in Tamil Nadu' },
    { icon: 'book', title: 'Made with teachers', text: 'Clear notes for exams' },
    { icon: 'badge', title: 'Checked by our team', text: 'We check each payment' },
  ],
  trustAria: 'About these notes',

  // ── Landing: FAQ ───────────────────────────────────────────────────────────
  faq: {
    eyebrow: 'QUESTIONS',
    titleStart: 'Common',
    titleAccent: 'questions.',
    sample: ['Can I see a sample first?', 'Yes. Tap Try free sample at the top of this page. It is free and needs no sign-up.'],
    how: ['How do I get my E-book?', '1. Pay with any UPI app. 2. Send us your payment screenshot. 3. We check your payment. Your E-book opens in your account automatically after we confirm it.'],
    why: ['Why do I need to send a screenshot?', 'We check each payment to keep it safe. After we confirm it, your E-book opens in your account by itself. You do not need to do anything else.'],
    afterPay: ['What do I get after I pay?', 'The Mathematics e-book for the board you selected.'],
    howLong: ['How long until I can read?'],
    howLongTime: (time) => `We check each payment. It is usually ${time}.`,
    howLongDefault: 'We confirm payments as fast as we can. If it is urgent, message us on WhatsApp.',
    locked: ['I paid but the notes are still locked.', 'Open My Notes to see your order status. If it says Pending, send your Order ID to us on WhatsApp.'],
    // Matches the real reader: it has a Download button once access is confirmed.
    download: ['Can I download the notes?', 'Yes. After we confirm your payment, you can read the notes here. Use the Download button to save a copy. Please do not share them.'],
    board: ['CBSE or Matriculation, which one?', 'Choose the board your school follows. Each board has its own notes.'],
    parent: ['I am a parent. How do I buy for my child?', "You can pay from your phone. Use your child's name and number to make the account. Your child can then log in and read."],
  },

  footer: { help: 'For any issue in accessing the app, WhatsApp here', whatsapp: 'Message us on WhatsApp', floating: 'Need help?', floatingAria: 'Message us on WhatsApp' },
  sticky: { sample: 'Try free sample', whatsappAria: 'Message us on WhatsApp' },

  // â”€â”€ Free sample: announcement bar, sample section, reader â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  announce: {
    text: (n) => `${BOOK_TITLES.cbse} · Try ${n} pages free.`,
    sample: 'Try free sample',
    dismiss: 'Close this message',
  },
  sampleSection: {
    eyebrow: 'FREE SAMPLE',
    title: 'Read before you buy.',
    text: (n) => `Try ${n} pages of the real book for free.`,
    textBoth: 'Try the real books for free. Pick your board.',
    cardTitle: (book) => book,
    cardMeta: (n, size) => `${n} pages · ${size} · Free`,
    book: BOOK_TITLES,
    previewAlt: (book) => `First page of the ${book} sample book`,
    meta: (book, n, size) => `${book} · ${n} pages · ${size}`,
    notStarting: 'Download not starting?',
    openNewTab: 'Open in a new tab',
    matricTitle: 'Sample for Matriculation is coming soon.',
    matricText: 'Message us on WhatsApp.',
    matricWhatsapp: 'Hi No.1 Vettri Academy, please tell me when the Matriculation sample is ready.',
  },
  reader: {
    title: 'Free sample',
    back: 'Back',
    page: (p, n) => `Page ${p} of ${n}`,
    goTo: 'Go to page',
    go: 'Go',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    night: 'Night reading',
    download: 'Download PDF',
    newTab: 'Open in new tab',
    loading: (n) => `Loading page 1 of ${n}`,
    continueFrom: (p) => `Continue from page ${p}`,
    startOver: 'Start from page 1',
    endTitle: 'That was the free sample. Buy the E-book to continue.',
    trouble: 'Having trouble?',
    troubleLink: "Open in your phone's PDF app",
    loadFailed: 'We could not open the sample. Please check your internet and try again.',
    retry: 'Try again',
  },

  // ── WhatsApp messages (sent from the student's phone) ───────────────────────
  whatsapp: {
    help: 'Hi No.1 Vettri Academy, I need help with the notes.',
    question: 'Hi No.1 Vettri Academy, I have a question about the notes.',
    soon: (n) => `Hi No.1 Vettri Academy, please tell me when the Class ${n} notes are ready.`,
    price: (n) => `Hi No.1 Vettri Academy, please tell me the price of the Class ${n} notes.`,
    order: (orderId, phone) => `Hi No.1 Vettri Academy, I want to know about my order ${orderId} (${phone}).`,
    forgot: 'Hi No.1 Vettri Academy, I forgot my notes password. Please send me a temporary password.',
  },

  // ── Checkout ───────────────────────────────────────────────────────────────
  checkout: {
    tabTitle: 'Get your notes',
    backToNotes: 'Back to notes',
    title: 'Buy your Mathematics e-book',
    stepsAria: 'Steps',
    steps: ['E-book', 'Pay', 'Send screenshot', 'Done'],
    step1: 'Step 1. Choose your e-book',
    classCard: (n) => `Class ${n}`,
    boardTitle: 'Your board',
    boardHint: 'Choose the board your school follows.',
    detailsTitle: 'Student details',
    detailsHint: 'Parents can fill this in. Use your child’s name and mobile number.',
    continuePay: 'Continue to payment',
    account: {
      ariaLabel: 'Account',
      newHere: 'New here',
      haveAccount: 'I already have an account',
      name: 'Student name',
      namePlaceholder: 'Name of the student',
      phone: 'Mobile number (WhatsApp)',
      phonePlaceholder: '10-digit number',
      createPassword: 'Create a password',
      password: 'Password',
      passwordPlaceholder: 'At least 6 characters',
      hintNew: 'You will use this password to read your notes later.',
      hintLogin: 'Forgot your password? Message us on WhatsApp and we will send a temporary password.',
      create: 'Create account and continue',
      login: 'Log in and continue',
      signedInWith: (phone) => `Logged in with ${phone}`,
      notYou: 'Not you?',
    },
    step2: 'Step 2. Pay with UPI',
    priceClosedTitle: 'Message us on WhatsApp for the price',
    priceClosedText: (n) => `Online payment for Class ${n} notes is not open yet. Message us and we will tell you the price.`,
    pendingTitle: 'We are checking your payment',
    pendingText: (orderId) => `Order ${orderId} is waiting. You can see the result in My Notes.`,
    seeStatus: 'See my order status',
    ownedTitle: 'You already have this E-book',
    openMyNotes: 'Open My Notes',
    amountLabel: 'Amount to pay',
    qrAlt: 'UPI QR code for No.1 Vettri Academy',
    qrCaption: 'On another device? Scan with any UPI app.',
    openUpi: 'Open in UPI app',
    upiIdLabel: 'UPI ID',
    copy: 'Copy',
    copied: 'Copied',
    copyAria: 'Copy UPI ID',
    copyFailed: 'Could not copy. Please copy the UPI ID yourself.',
    payee: 'Payee name',
    payInstructions: (amount) => `Pay ₹${amount}, then upload a screenshot of the successful payment here.`,
    paid: 'Upload payment screenshot',
    back: 'Back',
    step3: 'Step 3. Send your payment screenshot',
    dropEmpty: 'Tap to choose your screenshot (up to 5 MB)',
    dropAria: 'Payment screenshot',
    previewAlt: 'Your payment screenshot',
    remove: 'Remove',
    utrLabel: 'UPI transaction ID',
    utrHint: '(optional, helps us check faster)',
    utrPlaceholder: '12-digit number',
    sending: 'Sending…',
    send: 'Send screenshot',
    doneTitle: 'We got your payment details',
    statusTitle: 'Waiting for confirmation',
    dotsAria: 'Order progress',
    dots: ['Paid', 'Checking', 'Ready'],
    doneText: (hours) => `We will check your payment and open your notes. Usually within ${hours} hours. Your Order ID is`,
    messageUs: 'Message us on WhatsApp',
    doneHint: (phone) => `Keep your password safe. You will log in with ${phone} to read your notes.`,
    errNeedFile: 'Please send your payment screenshot.',
    errFileType: 'Please choose a picture of your payment.',
    errFileSize: 'This file is bigger than 5 MB. Please choose a smaller one.',
  },

  // ── My Notes (login, order status, library) ────────────────────────────────
  account: {
    loadingTab: 'My Notes',
    loginTab: 'Log in',
    passwordTab: 'Set a new password',
    loginTitleStart: 'Log in to',
    loginTitleAccent: 'My Notes',
    loginLead: 'Use the mobile number and password you made when you paid.',
    mobile: 'Mobile number',
    password: 'Password',
    login: 'Log in',
    forgot: 'Forgot your password?',
    forgotLink: 'Message us on WhatsApp',
    forgotEnd: 'and we will send a temporary password.',
    forgotNoNumber: 'Please contact the academy',
    newHereTitle: 'New here?',
    newHereText: 'You do not need to sign up first. Choose your class and pay. Your account is made in the same steps.',
    browse: 'Or look at the free samples first',
    forcedStart: 'Set a new',
    changeStart: 'Change your',
    passwordAccent: 'password',
    forcedLead: 'You logged in with a temporary password. Please choose your own password to continue.',
    tempPassword: 'Temporary password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    savePassword: 'Save password',
    updatePassword: 'Update password',
    passwordUpdated: 'Your password is changed.',
    eyebrow: 'MY NOTES',
    hello: 'Hello,',
    logout: 'Log out',
    ordersAria: 'Your orders',
    loadingOrders: 'Loading your orders',
    noOrdersTitle: 'You have not paid yet',
    noOrdersText: 'Choose your class to start.',
    browseNotes: 'Browse notes',
    pending: 'We got your payment details. We are checking them and will open your notes soon.',
    approved: 'Your payment is confirmed. Your E-book is ready below.',
    openEbook: 'Open E-book',
    rejected: 'We could not confirm this payment:',
    rejectedDefault: 'Please send a clearer screenshot.',
    askWhatsapp: 'Ask us on WhatsApp',
    reupload: 'Send screenshot again',
    utrShort: 'UPI transaction ID (optional)',
    sendAgain: 'Send again',
    orderClass: (n, board) => `Class ${n}${board ? ` · ${board}` : ''}`,
    libraryTitle: 'Your E-book',
    libraryEmptyTitle: 'No notes yet',
    libraryEmptyText: 'After we confirm your payment, your E-book will show here, sorted by subject.',
    libraryError: 'We could not load your notes.',
    read: 'Read',
    changePassword: 'Change password',
    shareNote: 'Your notes are linked to your account. Please do not share your login.',
    errNeedFile: 'Please choose a new screenshot first.',
    errFileSize: 'This file is bigger than 5 MB.',
  },

  // ── Reader ─────────────────────────────────────────────────────────────────
  viewer: {
    backAdmin: 'Admin',
    backMine: 'My Notes',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    download: 'Download',
    downloadAria: 'Download this note',
    opening: 'Opening your notes…',
    needLogin: 'Please log in',
    locked: 'These notes are locked',
    waitTitle: 'Please wait a little',
    unavailable: 'Notes are not available',
    login: 'Log in',
    seeNotes: 'See all notes',
    linkExpired: 'This link has expired. Please try again.',
    loadFailed: 'We could not open this note.',
    tryAgain: 'Try again',
    page: (n) => `Page ${n}`,
  },

  // ── Errors (shown in forms and toasts) ─────────────────────────────────────
  errors: {
    generic: 'Something went wrong. Please try again.',
    timeout: 'This is taking too long. Please check your internet and try again.',
    network: 'We could not connect. Please check your internet and try again.',
    imageUnreadable: 'We could not read this picture. Please choose a JPG or PNG.',
  },
};

// Class 10 shows the board name; Class 12 does not.
export const boardName = (classLevel, edition) => (Number(classLevel) === 10 ? COPY.store.boardNames[edition] || '' : '');
