import { Group, Mesh, MeshStandardMaterial } from 'three';

export function buildSanta(scene, sphere, box, gold) {
  const coat = new MeshStandardMaterial({ color: 0xd01731, roughness: 0.77 });
  const fur = new MeshStandardMaterial({ color: 0xfff4de, roughness: 0.9 });
  const leather = new MeshStandardMaterial({ color: 0x241d2b, roughness: 0.44 });
  const skin = new MeshStandardMaterial({ color: 0xffad83, roughness: 0.79 });
  const sack = new MeshStandardMaterial({ color: 0x8f442c, roughness: 0.95 });
  const root = new Group();
  const pose = new Group();
  root.name = 'santa';
  root.visible = false;
  root.add(pose);
  scene.add(root);

  function part(parent, shape, material, x, y, z, width, height, depth) {
    const mesh = new Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  }

  const ball = (...args) => part(pose, sphere, ...args);
  ball(coat, 0, 0.96, 0, 0.50, 0.57, 0.36);
  ball(fur, 0, 0.61, 0, 0.46, 0.12, 0.35);
  ball(leather, 0, 0.89, 0, 0.49, 0.108, 0.37);
  part(pose, box, gold, 0, 0.89, 0.356, 0.245, 0.19, 0.053);
  part(pose, box, leather, 0, 0.89, 0.386, 0.145, 0.105, 0.021);
  ball(sack, 0.33, 0.94, -0.31, 0.35, 0.48, 0.32).rotation.z = -0.24;
  ball(gold, 0.41, 1.35, -0.29, 0.13, 0.045, 0.095);

  ball(skin, 0, 1.66, 0.04, 0.30, 0.31, 0.27);
  ball(fur, 0, 1.506, 0.185, 0.308, 0.25, 0.202);
  ball(fur, 0, 1.602, 0.316, 0.191, 0.069, 0.077);
  ball(skin, 0, 1.653, 0.308, 0.081, 0.067, 0.075);
  ball(fur, 0, 1.851, 0.03, 0.333, 0.099, 0.28);
  ball(coat, -0.064, 1.99, 0.015, 0.295, 0.197, 0.23).rotation.z = 0.47;
  ball(fur, -0.305, 2.09, 0.04, 0.102, 0.102, 0.102);

  const limbs = [-1, 1].map((side) => {
    ball(leather, side * 0.11, 1.727, 0.279, 0.035, 0.046, 0.019);
    const leg = new Group();
    leg.position.set(side * 0.20, 0.49, 0);
    pose.add(leg);
    part(leg, sphere, coat, 0, -0.12, 0, 0.137, 0.24, 0.134);
    part(leg, sphere, leather, 0, -0.37, 0.08, 0.148, 0.12, 0.22);
    const arm = new Group();
    arm.position.set(side * 0.39, 1.34, 0.03);
    arm.rotation.z = side * 0.42;
    pose.add(arm);
    part(arm, sphere, coat, 0, -0.19, 0, 0.132, 0.24, 0.125);
    part(arm, sphere, fur, 0, -0.358, 0, 0.129, 0.08, 0.125);
    part(arm, sphere, leather, 0, -0.43, 0, 0.103, 0.116, 0.104);
    return { arm, leg, side };
  });

  return {
    root,
    animate({ age, phase, flinch }, reducedMotion) {
      const walking = phase === 'entering' || phase === 'leaving';
      const step = walking ? Math.sin(age * 12) * (reducedMotion ? 0.19 : 0.52) : 0;
      const lift = { tidying: -0.95, delivering: -1.25, tossing: -2.4 }[phase] ?? 0;
      pose.position.y = reducedMotion ? 0 : 0.038 * Math.abs(step) / 0.52;
      pose.rotation.x = reducedMotion ? 0 : -0.28 * flinch;
      for (const { arm, leg, side } of limbs) {
        leg.rotation.x = step * side;
        arm.rotation.x = lift - step * side * 0.78 - flinch * 0.35;
      }
    },
  };
}
