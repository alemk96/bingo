import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

export type AppLanguage = 'it' | 'en'

const LANG_STORAGE_KEY = 'bingo-web:lang:v1'

function detectInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'it' || saved === 'en') return saved
  } catch {
    // Ignore storage errors
  }
  if (typeof navigator !== 'undefined') {
    const navLang = navigator.language.toLowerCase()
    if (navLang.startsWith('en')) return 'en'
  }
  return 'it'
}

const resources = {
  it: {
    translation: {
      app: {
        title: 'Bingo Web',
        checkingSession: 'Verifica sessione in corso...',
        logout: 'Esci',
      },
      tabs: {
        create: {
          label: 'Crea Scheda',
          description: 'Inserisci 25 caselle e genera la griglia 5×5 casuale.',
        },
        play: {
          label: 'Gioca',
          description: 'Segna con una X le caselle che escono durante la partita.',
        },
        cards: {
          label: 'Le mie schede',
          description: 'Gestisci le schede salvate, condividile o gioca quelle ricevute.',
        },
        lobby: {
          label: 'Lobby',
          description: 'Crea o entra in una stanza multiplayer con amici.',
        },
      },
      theme: {
        ariaLabel: 'Tema interfaccia',
        system: 'Sistema',
        light: 'Chiaro',
        dark: 'Scuro',
      },
      language: {
        ariaLabel: 'Lingua interfaccia',
      },
      auth: {
        loginTitle: 'Accedi a Bingo Web',
        registerTitle: 'Crea il tuo account',
        pendingLobbySubtitle: 'Accedi per entrare nella lobby {{code}}.',
        defaultSubtitle: 'Accedi per creare, salvare, condividere e giocare le tue schede.',
        loginTab: 'Accedi',
        registerTab: 'Registrati',
        firstName: 'Nome',
        lastName: 'Cognome',
        email: 'Email',
        password: 'Password',
        confirmPassword: 'Conferma password',
        passwordMismatch: 'Le password non corrispondono.',
        minChars: '(min. 8 caratteri)',
        waiting: 'Attendere...',
        loginBtn: 'Accedi',
        registerBtn: 'Registrati',
        genericError: 'Controlla i dati inseriti e riprova.',
        networkError: 'Errore di connessione al server.',
      },
      cardThemes: {
        indigo: 'Classico',
        festive: 'Natale',
        emerald: 'Smeraldo',
        dark: 'Notte',
      },
      creator: {
        titleLabel: 'Titolo della scheda',
        titlePlaceholder: 'Es. Christmas Bingo',
        themeLabel: 'Tema colore scheda',
        inputModeAria: 'Modalità inserimento caselle',
        bulkTab: 'Incolla lista',
        fieldsTab: '25 campi',
        fillEmpty: 'Riempi caselle vuote',
        clear: 'Svuota',
        bulkHint: 'Inserisci una voce per riga (esattamente 25 voci).',
        bulkPlaceholder: 'Voce 1\nVoce 2\nVoce 3\n...',
        cellPlaceholder: 'Casella {{num}}',
        tooManyItems: 'Hai inserito {{count}} voci: rimuovine {{extra}} per arrivare esattamente a {{target}}.',
        duplicatesWarning: 'Attenzione: sono presenti voci duplicate ({{list}}).',
        generateBtn: 'Genera griglia 5×5',
        reshuffleBtn: 'Mescola ordine',
        playNowBtn: 'Gioca ora',
        previewTitle: 'Anteprima 5×5',
        downloadPng: 'Scarica PNG',
        printPdf: 'Stampa / PDF',
        saving: 'Salvataggio...',
        saveToProfile: 'Salva nel profilo',
        saveSuccess: 'Scheda salvata nel tuo profilo!',
        saveError: 'Errore nel salvataggio della scheda.',
      },
      board: {
        emptyTitle: 'Nessuna scheda attiva al momento.',
        emptyDesc: 'Crea prima una scheda da 25 caselle per iniziare a giocare e segnare le voci con la X.',
        goToCreate: 'Vai a Crea Scheda',
        bingoFull: 'BINGO! Hai completato tutta la scheda!',
        lineWon_one: 'CINQUINA! Hai completato {{count}} linea!',
        lineWon_other: 'CINQUINA! Hai completato {{count}} linee!',
        tapHint: 'Tocca una casella per segnare o rimuovere la X',
        markedCount: '{{count}} / {{total}} segnate',
        downloadPng: 'Scarica PNG',
        printPdf: 'Stampa / PDF',
        resetX: 'Azzera X',
        newCard: 'Nuova scheda',
        leaveLobby: 'Esci dalla lobby',
      },
      cards: {
        loadError: 'Impossibile caricare le schede.',
        networkError: 'Errore di connessione al server.',
        shareError: 'Errore durante la condivisione.',
        shareSuccess: 'Scheda condivisa con successo!',
        loading: 'Caricamento schede salvate...',
        myCardsTitle: 'Le mie schede ({{count}})',
        refresh: 'Aggiorna',
        emptyOwned: 'Non hai ancora salvato nessuna scheda nel tuo profilo.',
        createOne: 'Crea una scheda',
        markedSummary: '{{count}}/25 segnate · Condivisa con {{shared}} {{unit}}',
        user_one: 'utente',
        user_other: 'utenti',
        play: 'Gioca',
        share: 'Condividi',
        delete: 'Elimina',
        sharePrompt: 'Seleziona uno o più utenti con cui condividere:',
        cancel: 'Annulla',
        sending: 'Invio...',
        confirmShare: 'Condividi scheda',
        sharedWithMeTitle: 'Condivise con me ({{count}})',
        emptyShared: 'Nessuna scheda condivisa con te al momento.',
        fromOwner: 'Da',
      },
      autocomplete: {
        removeUser: 'Rimuovi {{name}}',
        placeholder: 'Cerca utente per nome, cognome o email...',
        searching: 'Ricerca in corso...',
        noResults: 'Nessun utente trovato.',
      },
      lobby: {
        bingoFullAlert: 'BINGO TOTALE! {{name}} ha completato tutta la scheda!',
        bingoLineAlert: 'BINGO! {{name}} ha completato una linea!',
        close: 'Chiudi',
        connectedTitle: 'Connesso in tempo reale',
        connectingTitle: 'Connessione...',
        roomLabel: 'Stanza:',
        copyLink: 'Copia link',
        invite: 'Invita',
        playersTitle: 'Giocatori ({{count}})',
        createTitle: 'Crea una nuova Lobby',
        createDesc: 'Genera un codice stanza e un link da condividere con gli amici.',
        partyName: 'Nome della partita',
        partyPlaceholder: 'Es. Tombola di Natale',
        useActiveCard: 'Usa le 25 caselle della scheda attiva ({{count}}/{{total}})',
        sharedItemsLabel: '25 caselle condivise (una per riga)',
        creating: 'Creazione in corso...',
        createBtn: 'Crea Lobby e genera link',
        lobbyReady: 'Lobby pronta',
        copyCode: 'Copia codice',
        shareBtn: 'Condividi',
        copied: '{{label}} copiato!',
        copyUnsupported: 'Copia non supportata dal browser',
        codeLabel: 'Codice',
        linkLabel: 'Link',
        joinTitle: 'Entra in una Lobby',
        joinDesc: 'Inserisci il codice stanza ricevuto da un amico.',
        codePlaceholder: 'Es. BNG-7K2M',
        searchBtn: 'Cerca',
        nicknameLabel: 'Il tuo nickname',
        nicknamePlaceholder: 'Es. Marco',
        itemsChoiceLabel: 'Quali caselle vuoi usare?',
        useSharedChoice: 'Usa le stesse voci della lobby (mescolate per te)',
        useCustomChoice: 'Inserisci un tuo set personalizzato (25 voci)',
        personalItemsLabel: 'Le tue 25 caselle (una per riga)',
        joining: 'Accesso...',
        joinBtn: 'Entra nella partita',
        playerJoined: '{{name}} è entrato nella lobby.',
        playerLeft: '{{name}} ha lasciato la lobby.',
        lobbyClosedDefault: 'La lobby è stata chiusa.',
        createError: 'Errore nella creazione della lobby.',
        notFoundError: 'Lobby non trovata.',
        joinError: 'Impossibile entrare nella lobby.',
      },
    },
  },
  en: {
    translation: {
      app: {
        title: 'Bingo Web',
        checkingSession: 'Checking session...',
        logout: 'Log out',
      },
      tabs: {
        create: {
          label: 'Create Card',
          description: 'Enter 25 cells and generate a random 5×5 grid.',
        },
        play: {
          label: 'Play',
          description: 'Mark cells with an X as they are called.',
        },
        cards: {
          label: 'My Cards',
          description: 'Manage your saved cards, share them, or play received ones.',
        },
        lobby: {
          label: 'Lobby',
          description: 'Create or join a multiplayer room with friends.',
        },
      },
      theme: {
        ariaLabel: 'Interface theme',
        system: 'System',
        light: 'Light',
        dark: 'Dark',
      },
      language: {
        ariaLabel: 'Interface language',
      },
      auth: {
        loginTitle: 'Sign in to Bingo Web',
        registerTitle: 'Create your account',
        pendingLobbySubtitle: 'Sign in to join lobby {{code}}.',
        defaultSubtitle: 'Sign in to create, save, share, and play your cards.',
        loginTab: 'Sign in',
        registerTab: 'Register',
        firstName: 'First name',
        lastName: 'Last name',
        email: 'Email',
        password: 'Password',
        confirmPassword: 'Confirm password',
        passwordMismatch: 'Passwords do not match.',
        minChars: '(min. 8 characters)',
        waiting: 'Please wait...',
        loginBtn: 'Sign in',
        registerBtn: 'Register',
        genericError: 'Please check your details and try again.',
        networkError: 'Server connection error.',
      },
      cardThemes: {
        indigo: 'Classic',
        festive: 'Christmas',
        emerald: 'Emerald',
        dark: 'Night',
      },
      creator: {
        titleLabel: 'Card title',
        titlePlaceholder: 'e.g. Christmas Bingo',
        themeLabel: 'Card color theme',
        inputModeAria: 'Cell input mode',
        bulkTab: 'Paste list',
        fieldsTab: '25 fields',
        fillEmpty: 'Fill empty cells',
        clear: 'Clear',
        bulkHint: 'Enter one item per line (exactly 25 items).',
        bulkPlaceholder: 'Item 1\nItem 2\nItem 3\n...',
        cellPlaceholder: 'Cell {{num}}',
        tooManyItems: 'You entered {{count}} items: remove {{extra}} to reach exactly {{target}}.',
        duplicatesWarning: 'Warning: duplicate items found ({{list}}).',
        generateBtn: 'Generate 5×5 grid',
        reshuffleBtn: 'Shuffle order',
        playNowBtn: 'Play now',
        previewTitle: '5×5 Preview',
        downloadPng: 'Download PNG',
        printPdf: 'Print / PDF',
        saving: 'Saving...',
        saveToProfile: 'Save to profile',
        saveSuccess: 'Card saved to your profile!',
        saveError: 'Error saving the card.',
      },
      board: {
        emptyTitle: 'No active card right now.',
        emptyDesc: 'Create a 25-cell card first to start playing and marking items with an X.',
        goToCreate: 'Go to Create Card',
        bingoFull: 'BINGO! You completed the entire card!',
        lineWon_one: 'LINE! You completed {{count}} line!',
        lineWon_other: 'LINE! You completed {{count}} lines!',
        tapHint: 'Tap a cell to mark or unmark an X',
        markedCount: '{{count}} / {{total}} marked',
        downloadPng: 'Download PNG',
        printPdf: 'Print / PDF',
        resetX: 'Reset X',
        newCard: 'New card',
        leaveLobby: 'Leave lobby',
      },
      cards: {
        loadError: 'Unable to load cards.',
        networkError: 'Server connection error.',
        shareError: 'Error while sharing.',
        shareSuccess: 'Card shared successfully!',
        loading: 'Loading saved cards...',
        myCardsTitle: 'My cards ({{count}})',
        refresh: 'Refresh',
        emptyOwned: 'You have not saved any cards to your profile yet.',
        createOne: 'Create a card',
        markedSummary: '{{count}}/25 marked · Shared with {{shared}} {{unit}}',
        user_one: 'user',
        user_other: 'users',
        play: 'Play',
        share: 'Share',
        delete: 'Delete',
        sharePrompt: 'Select one or more users to share with:',
        cancel: 'Cancel',
        sending: 'Sending...',
        confirmShare: 'Share card',
        sharedWithMeTitle: 'Shared with me ({{count}})',
        emptyShared: 'No cards have been shared with you yet.',
        fromOwner: 'From',
      },
      autocomplete: {
        removeUser: 'Remove {{name}}',
        placeholder: 'Search user by name or email...',
        searching: 'Searching...',
        noResults: 'No users found.',
      },
      lobby: {
        bingoFullAlert: 'FULL BINGO! {{name}} completed the entire card!',
        bingoLineAlert: 'BINGO! {{name}} completed a line!',
        close: 'Close',
        connectedTitle: 'Connected in real time',
        connectingTitle: 'Connecting...',
        roomLabel: 'Room:',
        copyLink: 'Copy link',
        invite: 'Invite',
        playersTitle: 'Players ({{count}})',
        createTitle: 'Create a new Lobby',
        createDesc: 'Generate a room code and a link to share with friends.',
        partyName: 'Game name',
        partyPlaceholder: 'e.g. Christmas Bingo',
        useActiveCard: 'Use the 25 cells from active card ({{count}}/{{total}})',
        sharedItemsLabel: '25 shared cells (one per line)',
        creating: 'Creating...',
        createBtn: 'Create Lobby & generate link',
        lobbyReady: 'Lobby ready',
        copyCode: 'Copy code',
        shareBtn: 'Share',
        copied: '{{label}} copied!',
        copyUnsupported: 'Copy not supported by browser',
        codeLabel: 'Code',
        linkLabel: 'Link',
        joinTitle: 'Join a Lobby',
        joinDesc: 'Enter the room code received from a friend.',
        codePlaceholder: 'e.g. BNG-7K2M',
        searchBtn: 'Find',
        nicknameLabel: 'Your nickname',
        nicknamePlaceholder: 'e.g. Alex',
        itemsChoiceLabel: 'Which cells do you want to use?',
        useSharedChoice: 'Use the lobby’s shared items (shuffled for you)',
        useCustomChoice: 'Enter your own custom set (25 items)',
        personalItemsLabel: 'Your 25 cells (one per line)',
        joining: 'Joining...',
        joinBtn: 'Join game',
        playerJoined: '{{name}} joined the lobby.',
        playerLeft: '{{name}} left the lobby.',
        lobbyClosedDefault: 'The lobby has been closed.',
        createError: 'Error creating lobby.',
        notFoundError: 'Lobby not found.',
        joinError: 'Unable to join lobby.',
      },
    },
  },
}

const initialLng = detectInitialLanguage()

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLng,
  fallbackLng: 'it',
  interpolation: {
    escapeValue: false,
  },
})

if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLng
}

export function setAppLanguage(lang: AppLanguage) {
  void i18n.changeLanguage(lang)
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang)
  } catch {
    // Ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang
  }
}

export default i18n
