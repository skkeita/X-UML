import { describe, expect, it } from 'vitest';
import { parse } from './parser';
import { addRelation, addPackage } from './edit';
import { addElement, setGroupOf } from './modelEdit';
import { validate } from './validate';
import { inferDiagramType, VOCABULARIES } from './vocabulary';
import { TEMPLATES } from './templates';
import { buildSvgString } from '../lib/exportSvg';
import { computeBoxes, layoutNewClasses } from './layout';
import { LIGHT } from './theme';

describe('diagramme de composants', () => {
  it('reconnaît composants, interfaces, fournie / requise', () => {
    const { diagram, errors } = parse(
      ['component Paiement "Service de paiement"', 'Paiement -() IPaiement', 'Commande -( IPaiement'].join('\n'),
    );
    expect(errors).toEqual([]);
    const byName = Object.fromEntries(diagram.classes.map((c) => [c.name, c]));
    expect(byName.Paiement.kind).toBe('component');
    expect(byName.Paiement.label).toBe('Service de paiement');
    // L'interface citée par -() / -( devient une boule ; l'autre extrémité reste une classe tant qu'elle n'est pas déclarée.
    expect(byName.IPaiement.kind).toBe('iface');
    expect(diagram.relations.map((r) => r.kind)).toEqual(['provided', 'required']);
    expect(inferDiagramType(diagram)).toBe('component');
  });

  it('garde un rectangle pour une interface déclarée comme classe', () => {
    const { diagram } = parse('A -() IStock\ninterface IStock {\n+ reserver(): void\n}');
    const i = diagram.classes.find((c) => c.name === 'IStock');
    expect(i?.kind).toBeUndefined();
    expect(i?.stereotype).toBe('interface');
  });

  it('un composant avec membres est un groupe dessiné autour d’eux', () => {
    const { diagram, errors } = parse('component A\ncomponent B\ncomponent Back "Back-end" : A, B');
    expect(errors).toEqual([]);
    expect(diagram.groups?.[0]).toMatchObject({ kind: 'component', title: 'Back-end', members: ['A', 'B'] });
  });

  it('écrit les connecteurs et les groupes depuis le mode visuel', () => {
    let src = addElement('', 'component', 'Service Stock').source;
    expect(src).toContain('component ServiceStock "Service Stock"');
    src = addRelation(src, 'ServiceStock', 'IStock', 'provided');
    expect(src).toContain('ServiceStock -() IStock');
    src = addRelation(src, 'Web', 'IStock', 'required');
    expect(src).toContain('Web -( IStock');
    src = addPackage(src, 'Back-end', ['ServiceStock'], 'component');
    expect(parse(src).diagram.groups?.[0].kind).toBe('component');
    // Un composant simple devient un groupe dès qu'il reçoit un membre.
    const g = setGroupOf('component Box\ncomponent X', 'X', 'Box');
    expect(g).toContain('component Box : X');
  });

  it('signale une interface requise que personne ne fournit', () => {
    const { diagram } = parse('component A\ncomponent B\nA -( IX\nB -() IY\nA -() B');
    const ids = validate(diagram).map((i) => i.id);
    expect(ids).toContain('iface-unprovided:IX');
    expect(ids).toContain('iface-unused:IY');
    expect(ids.some((id) => id.startsWith('iface-target:'))).toBe(true);
  });

  it('propose le vocabulaire des composants', () => {
    const v = VOCABULARIES.component;
    expect(v.create.map((c) => c.kind)).toContain('component');
    expect(v.relations.map((r) => r.kind)).toEqual(expect.arrayContaining(['provided', 'required']));
  });

  it('le modèle de composants est valide et s’exporte avec boules et douilles', () => {
    const t = TEMPLATES.find((x) => x.id === 'component');
    expect(t).toBeDefined();
    const { diagram, errors } = parse(t!.source);
    expect(errors).toEqual([]);
    expect(validate(diagram).filter((i) => i.level === 'warning')).toEqual([]);
    const positions = layoutNewClasses(diagram, {});
    const svg = buildSvgString(diagram, computeBoxes(diagram, positions), LIGHT);
    expect(svg).toContain('data-shape="component"');
    expect(svg).toContain('data-shape="iface"');
    expect((svg.match(/data-socket/g) ?? []).length).toBe(3);
    expect(svg).toContain('data-group-kind="component"');
  });
});
