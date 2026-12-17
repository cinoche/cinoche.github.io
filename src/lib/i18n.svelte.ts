export type Locale = 'fr' | 'en'

const STORAGE_KEY = 'cinoche-locale'

const dict = {
  fr: {
    search: 'Rechercher ou entrer une adresse…',
    'recent.title': 'Récemment utilisé',
    'recent.clear': 'Effacer les récents',
    'menu.language': 'Langue',
    'cat.all': 'Tout',
    'cat.streaming': 'Streaming',
    'cat.tv': 'Télé',
    'cat.sports': 'Sports',
    'cat.music': 'Musique',
    'cat.games': 'Jeux',
    'cat.tools': 'Outils',
    'tile.customUrl': 'Adresse web',
    'hero.featured': 'En vedette',
    'hero.open': 'Ouvrir',
    noResults: 'Aucun résultat',
    'url.title': 'Ouvrir une adresse web',
    'url.placeholder': 'https://…',
    'url.go': 'Aller',
    'info.title': 'À propos',
    'info.resolution': 'Résolution de la fenêtre',
    'info.userAgent': 'Agent utilisateur',
    'info.version': 'Version de Cinoche',
    'info.project': 'Projet',
    'fs.notFullscreen': "Cinoche n'est pas en plein écran.",
    'fs.question': 'Pour une meilleure expérience, voulez-vous passer en plein écran?',
    'fs.yes': 'Oui',
    'fs.no': 'Non',
    fullscreen: 'Plein écran',
    'bg.title': 'Arrière-plan',
    'bg.gradient': 'Dégradé',
    'bg.stars': 'Étoiles',
    'bg.road': 'Route',
    'bg.aurora': 'Aurore',
    'bg.grid': 'Grille',
    'bg.random': 'Aléatoire',
    close: 'Fermer',
    'waze.title': 'Waze, carte qui suit la voiture',
    'waze.back': 'Retour à Cinoche',
    'waze.zoomIn': 'Zoom avant',
    'waze.zoomOut': 'Zoom arrière',
    'waze.openFull': 'Ouvrir Waze complet',
    'waze.waiting': 'En attente de la position GPS…',
    'waze.denied':
      "Position refusée. Autorisez la localisation pour ce site dans le navigateur de la voiture, puis rechargez la page.",
    'waze.nogeo': "La géolocalisation n'est pas disponible dans ce navigateur.",
    'waze.stale':
      "Aucune nouvelle position GPS depuis un moment. C'est normal à l'arrêt ; en roulant, annulez l'itinéraire dans la navigation de la voiture.",
    'waze.next': 'prochaine vérif. dans {s} s',
    'waze.fixAgo': 'position il y a {age}',
    'waze.recentred': 'recentrée',
    'waze.still': 'immobile',
    'waze.whereTo': 'Où allez-vous ?',
    'waze.recents': 'Récents',
    'waze.noMatch': 'Aucun résultat pour cette recherche.',
    'waze.searchFailed': 'Recherche impossible pour le moment. Réessayez.',
  },
  en: {
    search: 'Search or enter an address…',
    'recent.title': 'Recently Used',
    'recent.clear': 'Clear Recently Used',
    'menu.language': 'Language',
    'cat.all': 'All',
    'cat.streaming': 'Streaming',
    'cat.tv': 'TV',
    'cat.sports': 'Sports',
    'cat.music': 'Music',
    'cat.games': 'Games',
    'cat.tools': 'Tools',
    'tile.customUrl': 'Web address',
    'hero.featured': 'Featured',
    'hero.open': 'Open',
    noResults: 'No results',
    'url.title': 'Open a web address',
    'url.placeholder': 'https://…',
    'url.go': 'Go',
    'info.title': 'About',
    'info.resolution': 'Window resolution',
    'info.userAgent': 'User agent',
    'info.version': 'Cinoche version',
    'info.project': 'Project',
    'fs.notFullscreen': 'Cinoche is not in fullscreen.',
    'fs.question': 'For a better experience, would you like to switch to fullscreen?',
    'fs.yes': 'Yes',
    'fs.no': 'No',
    fullscreen: 'Fullscreen',
    'bg.title': 'Background',
    'bg.gradient': 'Gradient',
    'bg.stars': 'Stars',
    'bg.road': 'Road',
    'bg.aurora': 'Aurora',
    'bg.grid': 'Grid',
    'bg.random': 'Random',
    close: 'Close',
    'waze.title': 'Waze, map that follows the car',
    'waze.back': 'Back to Cinoche',
    'waze.zoomIn': 'Zoom in',
    'waze.zoomOut': 'Zoom out',
    'waze.openFull': 'Open full Waze',
    'waze.waiting': 'Waiting for GPS position…',
    'waze.denied':
      "Location access denied. Allow location for this site in the car's browser, then reload the page.",
    'waze.nogeo': 'Geolocation is not available in this browser.',
    'waze.stale':
      "No new GPS position for a while. That's normal when parked; if you are driving, cancel the route in the car's navigation.",
    'waze.next': 'next check in {s} s',
    'waze.fixAgo': 'fix {age} ago',
    'waze.recentred': 're-centred',
    'waze.still': 'not moving',
    'waze.whereTo': 'Where to?',
    'waze.recents': 'Recents',
    'waze.noMatch': 'No match for that search.',
    'waze.searchFailed': 'Search is unavailable right now. Try again.',
  },
} as const

export type MessageKey = keyof (typeof dict)['fr']

function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (saved === 'fr' || saved === 'en') return saved
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en'
}

class I18n {
  locale = $state<Locale>(initialLocale())

  t = (key: MessageKey): string => dict[this.locale][key]

  toggle = () => {
    this.locale = this.locale === 'fr' ? 'en' : 'fr'
    localStorage.setItem(STORAGE_KEY, this.locale)
    document.documentElement.lang = this.locale
  }
}

export const i18n = new I18n()
