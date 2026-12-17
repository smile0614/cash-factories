// Отбор «содержательных» изображений: значки статусов статей (Feat lists, Good article), логотипы,
// пиктограммы, флажки-иконки, карты-локаторы и т. п. не являются материалом темы и в вопросы не попадают.

// Имя файла нормализуется: «_» и «-» → пробел, поэтому \b работает для латиницы («Feat lists.png», «Edit-clear.png»)
const NAME_BLOCK = /\b(icons?|feat|featured|good article|commons logo|logos?|symbols?|disambig\w*|question book|edit \w+|ambox|padlock|stars?|oojs|increase\d*|decrease\d*|steady\d*|pictograms?|nuvola|crystal clear|tango|gnome|emblem \w+|button|arrows?|flags?|coat of arms|blank|locator|location map|map|signature|stub|medal|ribbons?|order of|award|check ?mark|yes check|x mark|red x|placeholder|no image|question mark|infobox|sound|audio|speaker|portal|loudspeaker)\b|wiki|хорошая статья|избранн|логотип|звезда|флаг|герб|карта|подпись|орден|стрелка/i;
const DESC_BLOCK = /\b(icon|logo|pictogram|badge|symbol)\b|значок|иконк|пиктограм|логотип|эмблема[ _]раздела/i;
export const MIN_SIDE = 150;

/** Причина, по которой изображение не годится для викторины, или null, если оно содержательное. */
export function nonContentReason(img = {}) {
  const name = String(img.file || img.name || '').replace(/^[^:]+:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
  if (!/^image\/(jpeg|png|webp)$/.test(img.mime || 'image/jpeg')) return 'не фото/растровое изображение';
  const w = img.origWidth ?? img.width, hgt = img.origHeight ?? img.height;
  if ((w && w < MIN_SIDE) || (hgt && hgt < MIN_SIDE)) return `слишком маленькое (${w}×${hgt})`;
  if (NAME_BLOCK.test(name)) return 'служебный значок, логотип или карта (по имени файла)';
  if (DESC_BLOCK.test(img.description || '')) return 'служебный значок (по описанию файла)';
  return null;
}

export const isContentImage = img => !nonContentReason(img);
