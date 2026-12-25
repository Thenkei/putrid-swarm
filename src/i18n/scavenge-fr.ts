import { circuit, directory, haul, howl, pins, reach, records, rings, rummage, scale, stack, timing, vachette, type PuzzleBook } from '../core/scavenge';

export const scavengeFr = {
  hint: 'Un indice', hideHint: 'Masquer', noiseRisk: 'Le bruit porte jusque dans la rue. Une mauvaise prise et c’est fini.',
  back: 'Laisser tomber', cost: '{duration} dès le premier geste',
  paid: '{duration} déjà décomptées', ifRetry: 'Nouvel essai · ',
  retry: 'Réessayer · {duration}', spent: 'Tentative ratée · −{duration}', routeTest: 'Tester le passage', routeBroken: 'Le passage s’arrête à la pièce {n}.', inletBlocked: 'La première pièce bloque l’entrée.',
  cleanJob: 'Travail propre · le meilleur du lot',
  liftWarning: 'Le cliquet grince. À chaque secousse, la caisse du haut glisse un peu plus.',
  benchListen: 'Secouez une boîte. Écoutez.',
  benchHeard: 'La tondeuse se tait. Des pas crissent derrière le cabanon.',
  benchQuiet: 'Le bruit de la boîte résonne dans le cabanon vide.',
  benchLeave: 'Partir avec cette boîte et laisser le reste',
  crossbow: {
    name: 'Le Motard silencieux',
    title: 'Trois carreaux, pas d’arbalète',
    text: 'Deux ailes délavées sur la sangle. Trois carreaux dans la housse. La toile garde le creux d’une arbalète. Celui qui roulait avec aimait passer sans bruit. Au fond, un reçu rose.',
    /** Under the text, on its own: the one detail of the tips, never explained. */
    tips: 'Tout rouille dans cet atelier. Pas les trois pointes.',
    take: 'Garder les carreaux',
  },
  /** The Chief's detector, its board mended: what the circuit gives way to, and the button that takes it (core/dead-channel.ts). */
  detector: {
    lit: 'Le petit écran ambré se rallume. Un point, un bip. À dix secondes, il s’éteint. Le motif du dépôt n’a pas changé.',
    /** Under it from day 3 on: the only night it could serve is over. */
    late: 'Trop tard pour la quatre : elle remarche, et plus rien ne coupe. Dix secondes qui ne serviront à personne.',
    take: 'Emporter le détecteur',
  },
  circuit: 'Tournez les pièces pour former une ligne continue entre les deux flèches, puis testez le passage.',
  circuitAllowance: 'Au-delà de {free} pièces tournées, chacune coûte {duration} de jour.', circuitTurns: 'Pièces tournées : {n} sur {free}', circuitFumbled: 'Pièces tournées : {n} · à tâtons : −{duration}',
  tile: 'Pièce {n}', directions: ['haut', 'droite', 'bas', 'gauche'],
  /** Something swings or turns past a hand, with two things to take from it (core/catch.ts). */
  catch: {
    hint: 'Le point clair, c’est ce qu’il faut prendre. Appuyez quand il traverse l’arc de craie, sur l’image ou avec le bouton : la main se ferme aussitôt. L’anneau laissé derrière montre où il était.',
    allowance: 'Prises à vide : une gratuite, la deuxième coûte {duration} de jour, la troisième met fin à la fouille.',
    early: 'Trop tôt', late: 'Trop tard',
    caught: 'Prises : {n} / {total}', empty: 'à vide : {n} / {total}', lost: '−{duration}',
    over: {
      tools: 'Le clou a lâché. Panneau et outils sont partis derrière l’établi.',
      chairs: 'La pile a penché une fois de trop. Séance levée.',
      letters: 'Les rayons m’ont tapé sur les doigts. Le courrier reste en tournée.',
      nuts: 'La roue m’a tapé sur les doigts. Elle tourne toujours.',
    },
  },
  take: 'Récupérer le matériel',
  directory: 'Retrouvez le point de livraison dans l’annuaire local.',
  directoryOpen: 'Ouvrir l’annuaire',
  directoryMiss: 'Cette livraison ne correspond pas à l’avis de passage.',
  directoryCache: 'Colis en souffrance au cabanon du Tondeur, sous le récupérateur d’eau.',
  directoryMark: 'Marquer le cabanon sur la carte',
  records: 'Choisissez un disque que vous êtes prêt à sacrifier.',
  recordAim: 'Où lancer « {album} » ?',
  recordClear: 'Les paniers s’entrechoquent. Il file vers la porte et libère le rayon.',
  vachette: 'Fermez chaque barrière quand le repère entre dans la bande hachurée.',
  fairground: {
    start: 'Lancer la course', untimed: 'Jouer sans chrono', gate: 'Barrière {n} sur {total}', close: 'Fermer la barrière',
    early: 'Trop tôt. Elle fait demi-tour dans le couloir.',
    late: 'Trop tard. Elle retourne au galop dans l’arène.',
    clear: 'Elle est dans l’enclos. Le stand de lots est libre.',
  },
  /** A pile of long things, two of them worth taking (core/stack.ts). */
  pile: {
    hint: 'Ôtez d’abord ce qui repose sur les pièces marquées à la craie, en commençant par le dessus. Toucher à une pièce encore coincée fait tout tomber.',
    allowance: 'Au-delà de {free} pièces ôtées, chacune coûte {duration} de jour.',
    moved: 'Ôtées : {n} sur {free}', fumbled: 'Ôtées : {n} · temps perdu : −{duration}', found: 'marquées : {n} / {total}',
    fell: '{n} {n:pièce reposait|pièces reposaient} encore dessus. Tout s’est écroulé.',
    /** Said by a screen reader, piece by piece. */
    piece: 'Pièce {n}', marked: 'marquée à la craie', under: 'sous : {list}', bare: 'rien dessus',
  },
  /** Things weighed against each other (core/weighing.ts). */
  scales: {
    hint: 'Posez un objet sur le plateau : son poids se marque à la craie, et la balance dit ce qui manque. Il en faut deux, pile le compte. Un kilo de trop et tout tombe.',
    allowance: 'Au-delà de {free} pesées, chacune coûte {duration} de jour.',
    missing: 'Il manque', weighings: 'Pesées : {n} sur {free}', fumbled: 'Pesées : {n} · temps perdu : −{duration}',
    full: 'Le plateau n’en prend que deux. Il faut en ôter un.', dropped: '{n} {unit} de trop. Le plateau a tout lâché.',
    unknown: 'poids inconnu', onPan: 'sur le plateau', apple: 'Cagette {n}', sack: 'Sac {n}',
    parts: { battery: 'Batterie', tyres: 'Pneus', alternator: 'Alternateur', jerrycan: 'Jerrican', rim: 'Jante', crate: 'Caisse', muffler: 'Silencieux' },
  },
  /** Something drawn in by hand that catches on its way (core/haul.ts). */
  pull: {
    hint: 'Maintenez pour tirer, relâchez pour détendre. Un accroc doit passer d’une seule traite : abordez-le quand la jauge est encore sous son repère. Relâché en route, il recule.',
    allowance: 'Au-delà de {free} tractions, chacune coûte {duration} de jour.',
    hold: 'Maintenir pour tirer',
    pulls: 'Tractions : {n} sur {free}', fumbled: 'Tractions : {n} · temps perdu : −{duration}', passed: 'accrocs : {n} / {total}',
    gauge: { wire: 'Tension', string: 'Tension', copper: 'Tension', parcel: 'Tension', crate: 'Cliquet' },
    snapped: {
      wire: 'Le fil a cassé net.', string: 'La ficelle a cassé.', copper: 'Le tube s’est fendu. Un demi-serpentin ne vaut plus rien.',
      parcel: 'La ficelle a cassé. Le colis reste sous la cuve.', crate: 'Le cliquet a lâché.',
    },
  },
  /** A live mic moved about until its speaker goes quiet (core/howl.ts). */
  howl: {
    hint: 'Le micro entend sa propre enceinte. Déplacez-le, à la souris, au doigt ou avec les flèches : le larsen baisse quand on approche du seul endroit où la salle ne renvoie rien. Gardez-le là jusqu’à ce que la note meure, puis cherchez la suivante. Là où il baisse sans se taire, cherchez ailleurs.',
    allowance: 'Au-delà de {free} têtes tournées, chacune coûte {duration} de jour. La cinquième les fait tous entrer.',
    take: 'Prendre le micro', seek: 'Chercher où il se tait', keep: 'Ne plus bouger', drops: 'Ici, il baisse seulement',
    gauge: 'Larsen', notes: 'Notes : {n} / {total}', heads: 'têtes : {n} / {total}', lost: 'temps perdu : −{duration}',
    found: 'Dans la rue, toutes les têtes se sont tournées. Ils entrent.',
  },
  /** A hand slid under something that keeps coming down (core/reach.ts). */
  reach: {
    hint: 'Ça retombe toujours dans le même ordre : des pauses courtes, puis une longue. Comptez les coups, et passez la main dès que la longue commence. Maintenez pour avancer, relâchez pour ressortir.',
    allowance: 'Au-delà de {free} passages de main, chacun coûte {duration} de jour.',
    hold: 'Maintenir pour avancer la main', back: 'Relâcher pour ressortir', beat: 'Cadence',
    trips: 'Passages : {n} sur {free}', fumbled: 'Passages : {n} · temps perdu : −{duration}', brought: 'sortis : {n} / {total}',
    caught: {
      stamp: 'Le tampon est retombé sur mes doigts. « REFUSÉ », à l’encre rouge.',
      vice: 'L’étau a refermé les dents sur ma manche.',
      lid: 'Le couvercle s’est refermé sur mon pouce. Couleur prune, lui aussi.',
      till: 'Le tiroir a claqué sur mes doigts. Aucune vente.',
      bunk: 'La couchette est retombée sur ma main.',
    },
  },
  /** A padlock with numbered rings, felt open (core/ring-lock.ts). */
  rings: {
    hint: 'Tournez les bagues et regardez monter l’anse. Chacune a une seule encoche profonde, qui vaut quatre traits ; les autres s’arrêtent avant. Ne tirez qu’aux douze traits : une bague mal placée coince tout.',
    allowance: 'Au-delà de {free} crans, chacun coûte {duration} de jour.',
    ring: 'Bague {n}', gauge: 'Jeu de l’anse', pull: 'Tirer sur l’anse',
    clicks: 'Crans : {n} sur {free}', fumbled: 'Crans : {n} · temps perdu : −{duration}', rise: 'jeu : {n} / {total}',
    jammed: '{n:La bague|Les bagues} {list} {n:n’était|n’étaient} pas dans {n:son|leur} encoche profonde. L’anse s’est coincée.', and: 'et',
  },
  /** A key lock opened with a wire, pin by pin (core/pin-lock.ts). */
  pins: {
    hint: 'Une seule goupille coince à la fois : celle qui tressaille et se tient plus haut. Maintenez pour la pousser, et lâchez quand sa coupure entre dans la bande claire. Elle reste où on la laisse : on peut s’y reprendre. Trop haut, le fil casse.',
    allowance: 'Au-delà de {free} poussées, chacune coûte {duration} de jour.',
    push: 'Pousser', pin: 'Goupille {n}', pinched: 'Goupille {n}, coincée', placed: 'Goupille {n}, en place',
    pushes: 'Poussées : {n} sur {free}', fumbled: 'Poussées : {n} · temps perdu : −{duration}', set: '{n} sur {total} en place',
    snapped: 'Goupille {n} poussée trop haut. Le fil a cassé dans la serrure.',
  },
  rows: { 3: ['en haut', 'au milieu', 'en bas'], 4: ['en haut', 'sur la deuxième rangée', 'sur la troisième rangée', 'en bas'] }, circuitEnds: 'Entrée à gauche {a}, sortie à droite {b}.',
  rummageTimes: { 2: 'le double', 3: 'le triple' },
  rummageHow: { shake: 'Prenez un objet et secouez-le.', weigh: 'Prenez un objet et soupesez-le.', feel: 'Prenez un objet et palpez-le.' },
  rummage: 'Chaque test fait du bruit, {times} pour un contenant bruyant. Mettez les deux bons dans le sac avant d’être entendu. Une mauvaise prise met fin à la tentative.', rummageLoud: 'Bruyant',
  rummageTake: 'Prendre', rummageNoise: 'Bruit {n}/{max}', rummageFound: '{n} / {total} trouvés',
  rummageUnknown: 'Contenu inconnu.', rummageTooLoud: 'Un test de plus s’entendrait.', rummageKept: 'Dans le sac.',
  rummageQuiet: 'Plus de bruit possible : prenez ce que vous savez.', rummageWrong: '{item} : {what}. Mauvaise pioche.',
  spots: {
    shed: {
      planks: stack('Mikado du dimanche', 'Le Tondeur a jeté ses planches en tas. Deux sont saines, marquées à la craie. Les autres ne tiennent que par la peinture.', 'plank'),
      mesh: haul('Ça ne tient qu’à un fil', 'Trois rouleaux emmêlés. Un bout de fil dépasse. Il vient, puis il accroche.', 'wire'),
      bench: rummage('Le tiroir de l’établi', 'Deux boîtes de pièces se cachent parmi les vieilles graines.', 'Secouer', ['Boîte en fer', 'Bocal en verre', 'Boîte à cigares', 'Boîte à chaussures', 'Sac en toile', 'Pochette en carton'], 'Ça cliquette : des ressorts', ['Des graines qui crissent', 'Rien du tout'], 'shake'),
      drawers: rings('Graines sous clé', 'Le Tondeur a cadenassé son meuble à graines contre les mulots. Derrière les sachets, il range ses ressorts et une bobine de fil. Le cadenas à bagues est rouillé, mais il tourne encore, et l’anse a du jeu.'),
      toolwall: timing('Pendu à un clou', 'Deux outils pendent au panneau. Il oscille sur son dernier clou. À chaque passage, les manches me frôlent les doigts.', 'Décrocher', 'tools'),
      'parcel-cache': haul('Désolé de vous avoir manqué', 'Tournée B, arrêt 12. Le colis est sous la cuve pleine, ficelé serré. Il bute sur chaque pavé.', 'parcel'),
    },
    garage: {
      workbench: reach('L’étau a le hoquet', 'Au hoquet du compresseur, l’étau desserre les dents, puis remord. Entre les mâchoires, une batterie. Derrière, un paquet de ressorts.', 'vice'),
      locker: pins('Quelques clics avant la fermeture', 'Le mécano a monté un cadenas en coupe sur son armoire pour frimer. La clé est dedans, évidemment, avec ses chutes de tôle et une boîte de cartouches entamée. Reste un bout de fil raide.'),
      storeroom: scale('Inventaire au kilo', 'Deux places dans le monte-charge. Sur la grille, Gérard a écrit « AU KILO PRÈS » et souligné trois fois.', 'kg', 'Charge du monte-charge', 'parts'),
      shelves: rummage('Les cartons du magasinier', 'L’étagère du haut ploie sous des cartons sans étiquette. Deux pèsent le poids des vraies pièces. Chaque carton qu’on soulève fait trembler tout le rayonnage.', 'Soupeser', ['Caisse métallique', 'Bidon carré', 'Carton graisseux', 'Carton scotché', 'Carton Peugeot', 'Carton sans nom'], 'Lourd et dense : des pièces', ['Léger : des notices', 'Mou : des chiffons'], 'weigh'),
      toolchest: stack('Le tiroir du bas', 'Les clés ont été jetées en travers du tiroir. Gérard a marqué à la craie les deux qui coincent la boîte de ressorts.', 'wrench'),
      wreck: haul('Fin de course', 'Deux caisses sous l’épave, attachées ensemble. À chaque accroc, le cliquet du pont lâche un cran et la voiture descend d’un doigt.', 'crate'),
      crossbow: rings('La housse du motard', 'Une housse en toile est roulée sous l’établi, la fermeture tenue par un petit cadenas à bagues. Une hirondelle est gravée sur le corps du cadenas. Quelque chose de long et de rigide pèse à l’intérieur.'),
    },
    hardware: {
      timber: stack('Vendu au mètre', 'Les chevrons sont tombés en vrac dans le râtelier. Deux sont marqués à la craie : droits, secs, déjà payés.', 'plank'),
      meshrolls: haul('Défaire les spires', 'Le fil est pris dans le dévidoir. Le quincaillier a tiré trop fort : il en reste les plis, et sa pince.', 'wire'),
      springbin: reach('Le couvercle à ressort', 'Le couvercle bat tout seul sur son ressort. Au fond, une poignée de ressorts et des ferrures. Une marque de pouce sur le bord, couleur prune.', 'lid'),
      shelves: pins('Rayon sous chaîne', 'Le quincaillier a enchaîné son rayon de visserie avec un cadenas de démonstration, taillé en coupe pour montrer ses goupilles. Clé vendue séparément. Les bacs de boulons et la bobine de fil sont derrière la chaîne.'),
      counter: reach('Aucune vente', 'Un coup sur le comptoir, et le tiroir saute, claque, ressaute. Une pile de secours et une boîte de cartouches dans deux cases voisines.', 'till'),
      detector: circuit('Canal mort', '“Poste de police. Détecteur de mouvement. Motif : s’éteint au bout de dix secondes. Prêt jeudi.” Dans la mallette, un circuit fendu. Deux contacts entourés au crayon.'),
    },
    grocery: {
      batteries: rings('Antivol', 'Le présentoir à piles est fermé par un cadenas antivol, celui qui sert de démonstration à la caisse. Trois bagues, un repère en laiton, et les piles juste derrière la vitre.'),
      crates: scale('La bascule du primeur', 'La trappe tire sur la bascule. De l’autre côté, deux crochets vides à hauteur de cagette.', 'kg', 'Contrepoids', 'apples'),
      fridge: haul('Le serpentin', 'Le frigo est mort. Le cuivre du serpentin vaut de l’or, à condition de le sortir en un seul morceau. Chaque coude accroche au passage.', 'copper'),
      trolley: timing('La quatrième roue', 'Le caddie s’est renversé tout seul, et sa roue folle tourne encore. Deux écrous papillon la tiennent. Ils me filent sous les doigts à chaque tour.', 'Saisir l’écrou', 'nuts'),
      backroom: stack('Revenez demain', 'On a barricadé la porte avec ce qui traînait. Deux planches à la craie tiennent tout le reste. Par la vitre, je distingue des cagettes et une lampe de poche.', 'plank'),
      records: records(
        'Un dernier tour', 'Un infecté bloque le rayon. Un bruit dans la boutique le ferait bouger. La rue en est pleine.',
        ['Ballades pour un dimanche pluvieux', 'La polka du navet', 'Minuit à la laverie'],
        'Paniers métalliques vides', [['Sacs de farine', 'La farine étouffe le bruit. Il reste devant le rayon.'], ['Vitrine', 'La vitre éclate. Toute la rue a entendu.']],
      ),
      vachette: vachette('La Vachette', 'Derrière l’épicerie, une vachette infectée bloque le stand de lots. Trois barrières mènent à l’enclos.'),
    },
    post: {
      parcels: rummage('Retour à l’expéditeur', 'Le chariot déborde de colis jamais livrés. Deux cliquettent de piles et de ressorts. Chaque secousse résonne sous la verrière du tri.', 'Secouer', ['Boîte en fer-blanc', 'Colis « Fragile »', 'Colis kraft', 'Enveloppe matelassée', 'Colis ficelé', 'Tube en carton'], 'Ça cliquette : des piles', ['Du papier qui glisse', 'Quelque chose de mou'], 'shake'),
      string: haul('Le nœud du facteur', 'Le préposé a noué la ficelle au premier crochet, le fil de fer au dernier. Entre les deux, toute une carrière.', 'string'),
      cage: pins('Cadenas recommandé', 'Le facteur s’est envoyé la clé de la cage en recommandé. On voit l’enveloppe derrière les barreaux. On voit aussi les goupilles du cadenas : il a perdu sa plaque.'),
      sacks: scale('Dernière levée', 'Deux sacs par levée. Le poids du dernier envoi est encore sur le bordereau.', 'kg', 'Bordereau', 'sacks'),
      bicycle: timing('Dernière tournée', 'Le vélo de la Factrice est sur sa béquille, roue avant encore en mouvement. Deux lettres sont prises dans les rayons. Tant qu’elles y sont, la roue ne se démonte pas.', 'Saisir la lettre', 'letters'),
      minitel: directory('3615 PLANQUE', 'Un vieil avis de passage dépasse du terminal. Tournée B, arrêt 12. Le facteur a gardé une copie locale de son annuaire de livraison.', ['B / 12', 'B / 17', 'D / 12']),
    },
    police: {
      radios: circuit('Veuillez patienter', 'Les batteries restent prisonnières du chargeur sans courant. Une prise noircie de chaque côté de la carte.'),
      barriers: stack('Maintien de l’ordre à deux', 'Les barrières se sont couchées les unes sur les autres, sans doute pour protester. Deux portent encore leur marque à la craie. La remorque n’en prend pas plus.', 'barrier'),
      locker: rummage('Sous scellés', 'Le casier à scellés est ouvert, plein de sachets plastique. Deux contiennent de la tôle et des cartouches de chasse. Le plastique crisse sous les doigts, et la rue n’est pas loin.', 'Palper', ['Sachet à bulles', 'Sac kraft', 'Scellé B-102', 'Scellé B-205', 'Scellé B-307', 'Scellé B-409'], 'Du métal sous le plastique', ['Du tissu', 'Des papiers'], 'feel'),
      cell: reach('Extinction des feux', 'La couchette retombe par à-coups au bout de ses chaînes. Dessous, des maillons tordus et une poignée de ressorts.', 'bunk'),
      desk: reach('Le coup de tampon', 'Le tampon du Chef frappe à vide. Entre deux coups, j’aperçois dessous le boîtier à piles et son câble.', 'stamp'),
    },
    townhall: {
      boards: stack('Gouvernement de coalition', 'Les panneaux électoraux se sont effondrés, tous partis confondus. Deux sont encore solides, cochés à la craie. Pour les atteindre, il faudra écarter des candidats.', 'board'),
      pa: howl('Une minute de larsen', 'La sono de la Maire hurle encore : le micro entend sa propre enceinte. Dans la rue, des têtes se tournent. Débranchée d’un coup, elle claquerait jusqu’à l’église.'),
      sideboard: rings('L’argenterie', 'La Maire a cadenassé son buffet d’apparat : trois bagues, une cocarde, et la seule date qu’elle n’oublie jamais. Dedans, surtout des rallonges, les guirlandes du 14 Juillet roulées avec soin, et le registre des réclamations. Votre nom y figure deux fois, pour la tondeuse.'),
      chairs: timing('Chaises musicales en conseil réduit', 'La pile de chaises tangue. Deux goupilles tiennent les dernières, et leurs anneaux me passent sous les doigts.', 'Tirer la goupille', 'chairs'),
      leaflets: rummage('Fin de campagne', 'Sous l’estrade, une rangée de cartons de campagne. Deux ne contiennent pas des tracts mais les planches et les ferrures du stand démonté. Chaque carton qu’on tire fait grincer l’estrade.', 'Soupeser', ['Urne en tôle', 'Caisse à badges', '« Votez utile »', '« Avec vous »', '« Ensemble »', '« Fragile »'], 'Lourd, ça cogne : du bois', ['Léger : des tracts', 'Ça froisse : des affiches'], 'weigh'),
      siren: circuit('L’essai du mercredi', 'Le calendrier des essais est collé dans le boîtier. Sous la poussière, deux contacts en laiton brillent encore.'),
    },
  } satisfies PuzzleBook,
};
