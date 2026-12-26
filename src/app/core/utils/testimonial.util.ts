/**
 * Testimonial normalization — single source for CMS field aliases.
 * Records come in with inconsistent field names (name/clientName/fullName,
 * content/testimonialText/testimonial, designation/clientRole). Normalize once
 * and expose every alias so callers don't re-map.
 */
type AnyRecord = Record<string, unknown>;

export function normalizeTestimonial<T extends object>(t: T, index = 0): T {
  const r = t as AnyRecord;
  const name = r['name'] || r['clientName'] || r['fullName'] || '';
  const content = r['content'] || r['testimonialText'] || r['testimonial'] || '';
  return {
    ...t,
    id: r['_id'] || r['id'] || `${name || 'testimonial'}-${r['createdAt'] || index}`,
    name,
    clientName: name,
    fullName: name,
    designation: r['designation'] || r['clientRole'] || '',
    content,
    testimonialText: content,
    rating: r['rating'] || 0,
  };
}

export function normalizeTestimonials<T extends object>(list: T[] | null | undefined): T[] {
  return (Array.isArray(list) ? list : []).map((t, i) => normalizeTestimonial(t, i));
}
