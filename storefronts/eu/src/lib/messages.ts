export const languages = { it: "Italiano", en: "English", de: "Deutsch", fr: "Français" } as const;
export type Locale = keyof typeof languages;
export function isLocale(value: string): value is Locale {
  return Object.hasOwn(languages, value);
}

export const copy = {
  en: {
    language: "Language", shipping: "Delivery within Italy", shop: "Shop", cart: "Bag",
    headline: "Good things for every day.", intro: "Bags, travel accessories and smart essentials for wherever the day takes you.",
    browse: "Explore the collection", collection: "The collection", emptyCatalog: "No products are available right now.",
    loadError: "We couldn’t load all product details.", loading: "Checking availability…",
    from: "From", add: "Add to bag", added: "Added to your bag", variants: "Options", soldOut: "Sold out",
    emptyCart: "Your bag is empty.", unavailable: "An item is no longer available.", quantity: "Quantity", remove: "Remove",
    subtotal: "Subtotal", checkout: "Checkout", checkoutClosed: "Online checkout will open soon.",
    name: "First name", surname: "Last name", email: "Email", phone: "Phone", address: "Street and house number",
    city: "City", postal: "Postal code", province: "Province (e.g. MI)", country: "Country", italy: "Italy",
    shippingFee: "Delivery", total: "Total", deliveryTime: "Estimated delivery", terms: "Terms of sale",
    returns: "Returns", privacy: "Privacy", agree: "I accept the terms of sale.", pay: "Continue to Stripe",
    sending: "Preparing payment…", changed: "Your bag changed. Reload to review the latest prices and availability.",
    error: "We couldn’t prepare your payment. Please try again.", retry: "Try again", retryPayment: "Open payment again",
    received: "Order status", pending: "Payment has not been confirmed yet.", paid: "Payment received. Thank you for your order.",
    cancelled: "This order has been cancelled or refunded.", back: "Back to the collection",
  },
  it: {
    language: "Lingua", shipping: "Consegna in Italia", shop: "Negozio", cart: "Carrello",
    headline: "Belle cose per tutti i giorni.", intro: "Borse, accessori da viaggio e oggetti pratici per accompagnarti ogni giorno.",
    browse: "Esplora la collezione", collection: "La collezione", emptyCatalog: "Al momento non ci sono prodotti disponibili.",
    loadError: "Non è stato possibile caricare tutti i dettagli dei prodotti.", loading: "Verifica della disponibilità…",
    from: "Da", add: "Aggiungi al carrello", added: "Aggiunto al carrello", variants: "Varianti", soldOut: "Esaurito",
    emptyCart: "Il tuo carrello è vuoto.", unavailable: "Un articolo non è più disponibile.", quantity: "Quantità", remove: "Rimuovi",
    subtotal: "Subtotale", checkout: "Cassa", checkoutClosed: "Gli acquisti online saranno presto disponibili.",
    name: "Nome", surname: "Cognome", email: "Email", phone: "Telefono", address: "Via e numero civico",
    city: "Comune", postal: "CAP", province: "Provincia (es. MI)", country: "Paese", italy: "Italia",
    shippingFee: "Consegna", total: "Totale", deliveryTime: "Consegna prevista", terms: "Condizioni di vendita",
    returns: "Resi", privacy: "Privacy", agree: "Accetto le condizioni di vendita.", pay: "Continua su Stripe",
    sending: "Preparazione del pagamento…", changed: "Il carrello è cambiato. Ricarica la pagina per verificare prezzi e disponibilità.",
    error: "Non è stato possibile preparare il pagamento. Riprova.", retry: "Riprova", retryPayment: "Riapri il pagamento",
    received: "Stato dell’ordine", pending: "Il pagamento è in attesa di conferma.", paid: "Pagamento ricevuto. Grazie per il tuo ordine.",
    cancelled: "Questo ordine è stato annullato o rimborsato.", back: "Torna alla collezione",
  },
  de: {
    language: "Sprache", shipping: "Lieferung innerhalb Italiens", shop: "Shop", cart: "Warenkorb",
    headline: "Schöne Dinge für jeden Tag.", intro: "Taschen, Reisezubehör und praktische Begleiter für deinen Alltag.",
    browse: "Kollektion entdecken", collection: "Die Kollektion", emptyCatalog: "Derzeit sind keine Produkte verfügbar.",
    loadError: "Einige Produktdaten konnten nicht geladen werden.", loading: "Verfügbarkeit wird geprüft…",
    from: "Ab", add: "In den Warenkorb", added: "Im Warenkorb", variants: "Varianten", soldOut: "Ausverkauft",
    emptyCart: "Dein Warenkorb ist leer.", unavailable: "Ein Artikel ist nicht mehr verfügbar.", quantity: "Menge", remove: "Entfernen",
    subtotal: "Zwischensumme", checkout: "Kasse", checkoutClosed: "Der Online-Kauf ist in Kürze verfügbar.",
    name: "Vorname", surname: "Nachname", email: "E-Mail", phone: "Telefon", address: "Straße und Hausnummer",
    city: "Ort", postal: "Postleitzahl", province: "Provinz (z. B. MI)", country: "Land", italy: "Italien",
    shippingFee: "Versand", total: "Gesamt", deliveryTime: "Voraussichtliche Lieferung", terms: "Verkaufsbedingungen",
    returns: "Rückgabe", privacy: "Datenschutz", agree: "Ich akzeptiere die Verkaufsbedingungen.", pay: "Weiter zu Stripe",
    sending: "Zahlung wird vorbereitet…", changed: "Dein Warenkorb hat sich geändert. Lade die Seite neu, um Preise und Verfügbarkeit zu prüfen.",
    error: "Die Zahlung konnte nicht vorbereitet werden. Bitte versuche es erneut.", retry: "Erneut versuchen", retryPayment: "Zahlung erneut öffnen",
    received: "Bestellstatus", pending: "Die Zahlung wurde noch nicht bestätigt.", paid: "Zahlung erhalten. Vielen Dank für deine Bestellung.",
    cancelled: "Diese Bestellung wurde storniert oder erstattet.", back: "Zurück zur Kollektion",
  },
  fr: {
    language: "Langue", shipping: "Livraison en Italie", shop: "Boutique", cart: "Panier",
    headline: "De belles choses au quotidien.", intro: "Des sacs, des accessoires de voyage et des objets pratiques pour vous accompagner chaque jour.",
    browse: "Découvrir la collection", collection: "La collection", emptyCatalog: "Aucun produit disponible pour le moment.",
    loadError: "Certaines informations sur les produits sont indisponibles.", loading: "Vérification de la disponibilité…",
    from: "À partir de", add: "Ajouter au panier", added: "Ajouté au panier", variants: "Variantes", soldOut: "Épuisé",
    emptyCart: "Votre panier est vide.", unavailable: "Un article n’est plus disponible.", quantity: "Quantité", remove: "Retirer",
    subtotal: "Sous-total", checkout: "Commander", checkoutClosed: "Les achats en ligne seront bientôt disponibles.",
    name: "Prénom", surname: "Nom", email: "E-mail", phone: "Téléphone", address: "Rue et numéro",
    city: "Ville", postal: "Code postal", province: "Province (p. ex. MI)", country: "Pays", italy: "Italie",
    shippingFee: "Livraison", total: "Total", deliveryTime: "Livraison estimée", terms: "Conditions de vente",
    returns: "Retours", privacy: "Confidentialité", agree: "J’accepte les conditions de vente.", pay: "Continuer vers Stripe",
    sending: "Préparation du paiement…", changed: "Votre panier a changé. Actualisez la page pour vérifier les prix et les stocks.",
    error: "Le paiement n’a pas pu être préparé. Réessayez.", retry: "Réessayer", retryPayment: "Rouvrir le paiement",
    received: "Suivi de la commande", pending: "Le paiement est en attente de confirmation.", paid: "Paiement reçu. Merci pour votre commande.",
    cancelled: "Cette commande a été annulée ou remboursée.", back: "Retour à la collection",
  },
} satisfies Record<Locale, Record<string, string>>;

export function money(cents: number, locale: Locale) {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(cents / 100);
}
