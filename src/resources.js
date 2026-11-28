/**
 * /resources — choosing an alloy and temper for an extrusion: strength, forming, machining, welding,
 * finishing, corrosion, design. Minimum properties: Aluminum Association, Aluminum Standards and Data,
 * Table 12.1 (same limits as ASTM B221). Ratings: Aluminum Association Table 3.3 (A best … D/E least).
 */
import { e, html, page } from './html.js';

const ksi = v => `${v} ksi <small>(${Math.round(v * 6.895)} MPa)</small>`;

// alloy-temper, min tensile, min yield, elongation %, thickness note, corrosion, cold workability, machinability, arc weldability
const PROPS = [
	['6063-T5', 22, 16, 8, 'up to 0.500"', 'A', 'B', 'D', 'A'],
	['6063-T52', 22, 16, 8, 'up to 1.000" · max 30 / 25 ksi', 'A', 'B', 'D', 'A'],
	['6063-T6', 30, 25, '8–10', 'up to 1.000"', 'A', 'C', 'C', 'A'],
	['6061-T4', 26, 16, 16, 'all', 'B', 'B', 'C', 'A'],
	['6061-T6 / T6511', 38, 35, '8–10', 'all', 'B', 'C', 'C', 'A'],
	['6005A-T61', 38, 35, '8–10', 'up to 1.000"', 'B', 'B', 'C', 'A'],
	['6105-T5', 38, 35, 8, 'up to 0.500"', '', '', '', ''],
	['6351-T6', 42, 37, '8–10', 'up to 0.749"', '', '', '', ''],
	['6082-T6', 45, 38, 8, '0.200–1.000"', 'B', 'C', 'C', 'A'],
	['2024-T3', 57, 42, 10, 'up to 0.249"', 'D', '', '', 'C'],
	['7075-T6', 78, 70, 7, 'up to 0.249"', 'C', '', '', 'D']
];

const T = {
	en: {
		title: 'Engineering resources',
		lead: 'How to pick the alloy, temper and finish for an aluminum extrusion: strength, forming, machining, welding, anodizing and corrosion, with the numbers to check against your drawing.',
		toc: 'On this page',
		pick: 'Choosing an alloy',
		pick_rows: [
			['6063', 'Architectural, trim, frames, furniture, heat sinks, thin or complex shapes.', 'Easiest to extrude, best surface and anodized finish, very good corrosion resistance. Lower strength.'],
			['6061', 'Structural parts, machined parts, frames, brackets, marine and transport.', 'The general-purpose structural alloy: good strength, weldable, machines well in T6. Finish less uniform than 6063.'],
			['6005A / 6105', 'Structural hollows, trailer and truck parts, platforms, solar racking.', 'About the strength of 6061-T6, but extrudes more easily in thin walls and hollows.'],
			['6351 / 6082', 'Heavier structural sections, cranes, scaffolding, metric (European) designs.', 'A little stronger than 6061-T6. 6082 is the usual European structural alloy.'],
			['6463', 'Bright decorative trim.', 'A purer 6063 made to take a bright anodized or polished finish.'],
			['6262, 2011', 'Screw-machine and high-volume machined parts.', 'Free-machining alloys: small chips, good tool life. Ask before welding.'],
			['7075', 'Aerospace, tooling, highly loaded parts.', 'Twice the strength of 6061-T6. Not suitable for fusion welding and needs protection against corrosion.']
		],
		pick_cols: ['Alloy', 'Typical uses', 'Why'],
		props: 'Strength and ratings by alloy and temper',
		props_note: 'Minimum mechanical properties guaranteed for extrusions, at the wall thickness shown. Typical values are higher. Ratings compare the alloys from A (best) to D or E (least); 6063-T5/T52 and 6005A-T61 use the closest temper the source rates (T1, T5). — means not rated by the source.',
		props_cols: ['Alloy-temper', 'Min. tensile', 'Min. yield', 'Elong. %', 'Thickness', 'Corrosion', 'Cold forming', 'Machining', 'Arc welding'],
		tempers: 'Tempers in plain words',
		temper_rows: [
			['F', 'As extruded, no property guarantee.'],
			['O', 'Annealed: softest and most formable, lowest strength.'],
			['T1', 'Cooled from the press and naturally aged.'],
			['T4', 'Solution heat-treated and naturally aged. Bends well; can be aged to T6 after forming.'],
			['T5', 'Cooled from the press and artificially aged. Common for 6063 and 6105.'],
			['T52', 'A 6063 temper with a capped strength range (22–30 ksi tensile). Bends more easily than T5 or T6; common for architectural work.'],
			['T6', 'Solution heat-treated and artificially aged: full strength.'],
			['T61', 'T6 with modified aging (6005A).'],
			['T6511', 'T6, stress-relieved by stretching. Machines with less distortion; minor straightening allowed.'],
			['T73', 'Over-aged 7075: a little less strength, much better resistance to stress-corrosion cracking.']
		],
		form: 'Bending and forming',
		form_items: [
			'Softer tempers bend tighter: O and T4 bend best, T6 least. For tight bends, form in T4 and age to T6 afterwards, or choose 6063-T52.',
			'6063 forms more easily than 6061, 6005A or 6082 in the same temper.',
			'Thicker walls and sharper inside corners need larger bend radii. Generous inside radii also help the extruder fill the die.',
			'Test-bend a sample from the actual lot when the radius is tight. Properties vary between the minimum and typical values.'
		],
		weld: 'Welding',
		weld_items: [
			'All common 6xxx alloys are readily welded by MIG and TIG (rating A).',
			'Welding softens the heat-affected zone. The Aluminum Design Manual uses about 24 ksi tensile for welded 6061-T6 and 6005A, and about 17 ksi for 6063 (against 38 and 22–30 ksi unwelded). Size joints for the welded strength, or heat-treat again after welding.',
			'Filler: 4043 flows well and is less crack-sensitive; 5356 is stronger in shear and stays closer in colour after anodizing.',
			'2024 and 7075 are not recommended for arc welding: join them mechanically or by resistance welding.'
		],
		machine: 'Machining',
		machine_items: [
			'Harder tempers machine better: T6 and T6511 give cleaner chips than O or T4, which are gummy.',
			'For high-volume turned parts, free-machining 6262 (and 2011) give the best chips and tool life.',
			'T6511 is stress-relieved by stretching, so long parts move less after heavy machining.'
		],
		finish: 'Anodizing and finishing',
		finish_items: [
			'6063 and 6463 give the most uniform clear and colour anodized finish; 6463 takes a bright finish.',
			'6061, 6005A and 6082 anodize well for protection, but their appearance is less uniform from lot to lot. Tell us when appearance matters.',
			'2xxx and 7xxx alloys anodize with a duller, yellowish tone and are usually hard-coated or painted.',
			'Powder coat and paint work on all these alloys over a proper pretreatment.'
		],
		corrosion: 'Corrosion',
		corrosion_items: [
			'6xxx alloys resist corrosion well (A or B) and can be used outdoors and near the sea without protection.',
			'2xxx and 7xxx need protection (anodizing, paint or cladding) in outdoor or wet service. Choose 7075-T73 where stress-corrosion cracking is a risk.',
			'Isolate aluminum from steel, copper and stainless with washers, tape or coatings to avoid galvanic corrosion in wet conditions.'
		],
		design: 'Designing an extrusion',
		design_items: [
			'A standard die costs nothing extra; a new custom die is a one-time charge, usually modest for simple shapes.',
			'Keep wall thicknesses as uniform as you can and round inside corners. Very thin walls next to thick ones cool unevenly and distort.',
			'Weight per foot = cross-section area (in²) × 1.17 for 6xxx alloys (density 0.0975 lb/in³).',
			'Dimensional tolerances for extrusions come from the Aluminum Association / ANSI H35.2 tables; tighter "precision" tolerances are possible when asked for.',
			'Mill lengths are usually 12\', 16\', 20\' or 24\'; cut-to-length is available.'
		],
		links: 'Further reading',
		link_rows: [
			['https://www.aluminum.org/sites/default/files/2022-12/Table_12.1.pdf', 'Aluminum Association — mechanical property limits for extrusions (Table 12.1)'],
			['https://www.aluminum.org/sites/default/files/2022-12/Table_3.3.pdf', 'Aluminum Association — comparative characteristics: corrosion, forming, machining, welding (Table 3.3)'],
			['https://store.astm.org/b0221-12.html', 'ASTM B221 — aluminum alloy extruded bars, rods, wire, profiles and tubes'],
			['https://www.anodizing.org/alloy-temper', 'Aluminum Anodizers Council — alloy and temper for anodizing'],
			['https://aec.org/', 'Aluminum Extruders Council — design guides and extrusion basics']
		],
		disclaimer: 'For guidance only. Confirm alloy, temper, properties and tolerances with the mill certificate and your engineer of record.',
		cta: 'Ready to source? Find your profile or draw a custom one, choose the alloy and temper, and send us one request.'
	},
	fr: {
		title: 'Ressources techniques',
		lead: 'Comment choisir l’alliage, la trempe et la finition d’un profilé d’aluminium : résistance, formage, usinage, soudage, anodisation et corrosion, avec les valeurs à vérifier sur vos plans.',
		toc: 'Sur cette page',
		pick: 'Choisir un alliage',
		pick_rows: [
			['6063', 'Architecture, moulures, cadres, mobilier, dissipateurs, formes minces ou complexes.', 'Le plus facile à extruder, meilleur fini de surface et d’anodisation, très bonne résistance à la corrosion. Résistance plus faible.'],
			['6061', 'Pièces structurales et usinées, cadres, supports, marine et transport.', 'L’alliage structural polyvalent : bonne résistance, soudable, s’usine bien en T6. Fini moins uniforme que le 6063.'],
			['6005A / 6105', 'Profilés creux structuraux, remorques, camions, plateformes, supports solaires.', 'Résistance proche du 6061-T6, mais s’extrude plus facilement en parois minces et en creux.'],
			['6351 / 6082', 'Sections structurales plus lourdes, grues, échafaudages, conceptions métriques (européennes).', 'Un peu plus résistant que le 6061-T6. Le 6082 est l’alliage structural européen courant.'],
			['6463', 'Moulures décoratives brillantes.', 'Un 6063 plus pur, conçu pour un fini anodisé ou poli brillant.'],
			['6262, 2011', 'Décolletage et pièces usinées en grande série.', 'Alliages de décolletage : copeaux courts, bonne durée des outils. Demandez avant de souder.'],
			['7075', 'Aéronautique, outillage, pièces très sollicitées.', 'Deux fois la résistance du 6061-T6. Ne convient pas au soudage par fusion et doit être protégé contre la corrosion.']
		],
		pick_cols: ['Alliage', 'Usages courants', 'Pourquoi'],
		props: 'Résistance et cotes par alliage et trempe',
		props_note: 'Propriétés mécaniques minimales garanties pour les profilés, à l’épaisseur indiquée. Les valeurs typiques sont plus élevées. Les cotes comparent les alliages de A (meilleur) à D ou E (moins bon); 6063-T5/T52 et 6005A-T61 reprennent la trempe la plus proche cotée par la source (T1, T5). — : non coté par la source.',
		props_cols: ['Alliage-trempe', 'Traction min.', 'Limite élast. min.', 'Allong. %', 'Épaisseur', 'Corrosion', 'Formage à froid', 'Usinage', 'Soudage à l’arc'],
		tempers: 'Les trempes en clair',
		temper_rows: [
			['F', 'Brut d’extrusion, sans garantie de propriétés.'],
			['O', 'Recuit : le plus mou et le plus formable, résistance minimale.'],
			['T1', 'Refroidi à la sortie de la presse et vieilli naturellement.'],
			['T4', 'Mis en solution et vieilli naturellement. Se plie bien ; peut être vieilli en T6 après formage.'],
			['T5', 'Refroidi à la sortie de la presse et vieilli artificiellement. Courant pour le 6063 et le 6105.'],
			['T52', 'Trempe du 6063 à plage de résistance plafonnée (22 à 30 ksi). Se plie plus facilement que le T5 ou le T6 ; courante en architecture.'],
			['T6', 'Mis en solution et vieilli artificiellement : pleine résistance.'],
			['T61', 'T6 avec vieillissement modifié (6005A).'],
			['T6511', 'T6 détensionné par traction. S’usine avec moins de déformation ; léger redressage permis.'],
			['T73', '7075 survieilli : un peu moins résistant, bien meilleure résistance à la corrosion sous tension.']
		],
		form: 'Pliage et formage',
		form_items: [
			'Les trempes plus molles se plient plus serré : O et T4 le mieux, T6 le moins. Pour un pliage serré, formez en T4 puis vieillissez en T6, ou choisissez le 6063-T52.',
			'Le 6063 se forme plus facilement que le 6061, le 6005A ou le 6082 dans la même trempe.',
			'Les parois plus épaisses et les angles intérieurs vifs demandent des rayons de pliage plus grands. Des rayons intérieurs généreux aident aussi l’extrudeur à remplir la filière.',
			'Faites un essai de pliage sur un échantillon du lot réel quand le rayon est serré. Les propriétés varient entre le minimum et les valeurs typiques.'
		],
		weld: 'Soudage',
		weld_items: [
			'Tous les alliages 6xxx courants se soudent facilement en MIG et TIG (cote A).',
			'Le soudage adoucit la zone affectée thermiquement. L’Aluminum Design Manual retient environ 24 ksi en traction pour le 6061-T6 et le 6005A soudés, et environ 17 ksi pour le 6063 (contre 38 et 22 à 30 ksi non soudés). Dimensionnez les joints selon la résistance soudée ou refaites le traitement thermique après soudage.',
			'Métal d’apport : le 4043 coule bien et fissure moins ; le 5356 est plus résistant en cisaillement et garde une couleur plus proche après anodisation.',
			'Le 2024 et le 7075 ne sont pas recommandés pour le soudage à l’arc : assemblez-les mécaniquement ou par soudage par résistance.'
		],
		machine: 'Usinage',
		machine_items: [
			'Les trempes plus dures s’usinent mieux : T6 et T6511 donnent des copeaux plus nets que O ou T4, qui collent.',
			'Pour les pièces tournées en grande série, le 6262 (et le 2011) de décolletage donnent les meilleurs copeaux et la meilleure durée des outils.',
			'Le T6511 est détensionné par traction : les pièces longues bougent moins après un usinage important.'
		],
		finish: 'Anodisation et finition',
		finish_items: [
			'Le 6063 et le 6463 donnent l’anodisation claire et colorée la plus uniforme ; le 6463 accepte un fini brillant.',
			'Le 6061, le 6005A et le 6082 s’anodisent bien pour la protection, mais leur aspect varie d’un lot à l’autre. Dites-nous quand l’aspect compte.',
			'Les alliages 2xxx et 7xxx s’anodisent avec une teinte plus terne et jaunâtre ; on les anodise dur ou on les peint.',
			'La peinture en poudre et la peinture conviennent à tous ces alliages sur un prétraitement adéquat.'
		],
		corrosion: 'Corrosion',
		corrosion_items: [
			'Les alliages 6xxx résistent bien à la corrosion (A ou B) et s’utilisent à l’extérieur et en bord de mer sans protection.',
			'Les 2xxx et 7xxx doivent être protégés (anodisation, peinture ou placage) à l’extérieur ou en milieu humide. Choisissez le 7075-T73 s’il y a un risque de corrosion sous tension.',
			'Isolez l’aluminium de l’acier, du cuivre et de l’inox (rondelles, ruban, revêtement) pour éviter la corrosion galvanique en milieu humide.'
		],
		design: 'Concevoir un profilé',
		design_items: [
			'Une filière standard ne coûte rien de plus ; une nouvelle filière sur mesure est un coût unique, souvent modeste pour une forme simple.',
			'Gardez des épaisseurs de paroi aussi uniformes que possible et arrondissez les angles intérieurs. Des parois très minces à côté de parois épaisses refroidissent inégalement et se déforment.',
			'Poids au pied = aire de la section (po²) × 1,17 pour les alliages 6xxx (masse volumique 0,0975 lb/po³).',
			'Les tolérances dimensionnelles des profilés viennent des tableaux de l’Aluminum Association / ANSI H35.2 ; des tolérances « de précision » plus serrées sont possibles sur demande.',
			'Les longueurs d’usine sont en général de 12, 16, 20 ou 24 pi ; la coupe sur mesure est offerte.'
		],
		links: 'Pour aller plus loin',
		link_rows: [
			['https://www.aluminum.org/sites/default/files/2022-12/Table_12.1.pdf', 'Aluminum Association — limites de propriétés mécaniques des profilés (tableau 12.1)'],
			['https://www.aluminum.org/sites/default/files/2022-12/Table_3.3.pdf', 'Aluminum Association — caractéristiques comparées : corrosion, formage, usinage, soudage (tableau 3.3)'],
			['https://store.astm.org/b0221-12.html', 'ASTM B221 — barres, tiges, fils, profilés et tubes extrudés en alliage d’aluminium'],
			['https://www.anodizing.org/alloy-temper', 'Aluminum Anodizers Council — alliage et trempe pour l’anodisation'],
			['https://aec.org/', 'Aluminum Extruders Council — guides de conception et notions d’extrusion']
		],
		disclaimer: 'À titre indicatif seulement. Confirmez l’alliage, la trempe, les propriétés et les tolérances avec le certificat d’usine et votre ingénieur.',
		cta: 'Prêt à commander ? Trouvez votre profilé ou dessinez-en un sur mesure, choisissez l’alliage et la trempe, et envoyez-nous une seule demande.'
	}
};

export async function resourcesPage(c) {
	const r = T[c.lang] || T.en;
	const list = items => `<ul class="ms-res__list">${items.map(i => `<li>${e(i)}</li>`).join('')}</ul>`;
	const sections = [
		['pick', `<div class="ms-table-wrap"><table class="ms-table"><thead><tr>${r.pick_cols.map(h => `<th>${e(h)}</th>`).join('')}</tr></thead><tbody>${r.pick_rows.map(([a, u, w]) => `<tr><th class="ms-mono">${e(a)}</th><td>${e(u)}</td><td>${e(w)}</td></tr>`).join('')}</tbody></table></div>`],
		['props', `<p class="ms-hint">${e(r.props_note)}</p><div class="ms-table-wrap"><table class="ms-table ms-res__props"><thead><tr>${r.props_cols.map((h, i) => `<th${i && i < 4 ? ' class="ms-num"' : ''}>${e(h)}</th>`).join('')}</tr></thead><tbody>${PROPS.map(([at, uts, ys, el, th, ...rates]) => `<tr><th class="ms-mono">${e(at)}</th><td class="ms-num">${ksi(uts)}</td><td class="ms-num">${ksi(ys)}</td><td class="ms-num">${el}</td><td>${e(th)}</td>${rates.map(x => `<td class="ms-rate ms-rate--${x || 'na'}">${x || '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`],
		['tempers', `<table class="ms-table"><tbody>${r.temper_rows.map(([k, v]) => `<tr><th class="ms-mono">${e(k)}</th><td>${e(v)}</td></tr>`).join('')}</tbody></table>`],
		['form', list(r.form_items)],
		['weld', list(r.weld_items)],
		['machine', list(r.machine_items)],
		['finish', list(r.finish_items)],
		['corrosion', list(r.corrosion_items)],
		['design', list(r.design_items)],
		['links', `<ul class="ms-res__list">${r.link_rows.map(([href, label]) => `<li><a href="${href}" rel="noopener" target="_blank">${e(label)}</a></li>`).join('')}</ul>`]
	];

	const body = `
<section class="ms-wrap ms-section ms-res">
  <h1>${e(r.title)}</h1>
  <p class="ms-lead">${e(r.lead)}</p>
  <nav class="ms-res__toc" aria-label="${e(r.toc)}">${sections.map(([k]) => `<a href="#${k}">${e(r[k])}</a>`).join('')}</nav>
  ${sections.map(([k, content]) => `<section id="${k}" class="ms-res__section"><h2>${e(r[k])}</h2>${content}</section>`).join('')}
  <p class="ms-hint">${e(r.disclaimer)}</p>
  <p class="ms-res__cta">${e(r.cta)} <a class="ms-btn ms-btn--primary" href="/catalog">${e(c.t('nav_catalog'))}</a> <a class="ms-btn" href="/custom">${e(c.t('nav_custom'))}</a></p>
</section>`;

	return html(page({ ...c, title: r.title, description: r.lead, body, active: 'resources' }));
}
