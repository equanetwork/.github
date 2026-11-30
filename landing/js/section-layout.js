// Browser chrome can resize the visible viewport without moving the sections.
// Only a change to their actual layout invalidates an in-flight composition.
export function trackSectionLayout(sections) {
  const measure = () => [innerWidth, ...sections.flatMap(section => {
    const box = section.getBoundingClientRect();
    return [box.top + scrollY, box.left + scrollX, box.width, box.height];
  })];
  let previous = measure();
  return () => {
    const current = measure();
    const changed = current.some((value, index) => Math.abs(value - previous[index]) > 1);
    previous = current;
    return changed;
  };
}
