import { defineWorkerModule, resolvePlaneRef, type Vec3 } from '@kernel/api';
import { tangentPlaneParams, workPlaneParams } from './params';
import { matchCylinder, tangentPlane } from './tangent';

export default defineWorkerModule({
  id: 'feature-workplane',
  features: {
    'feature-workplane.offset': (raw, _kernel, context) => {
      const p = workPlaneParams.parse(raw);
      const base = resolvePlaneRef(p.base, context.workPlane);
      const n = base.normal;
      const origin: Vec3 = [base.origin[0] + n[0] * p.offset, base.origin[1] + n[1] * p.offset, base.origin[2] + n[2] * p.offset];
      return { workPlane: { ...base, origin } };
    },
    'feature-workplane.tangent': (raw, kernel, context) => {
      const p = tangentPlaneParams.parse(raw);
      const body = context.body(p.bodyId) ?? context.body();
      // Follow the face when its diameter changed; without the body, use the stored face.
      const current = body ? matchCylinder(p.cylinder, kernel.faces(body.solid).map((f) => f.cylinder)) : null;
      if (body && !current) throw new Error('The cylindrical face of this work plane no longer exists');
      return { workPlane: tangentPlane(current ?? p.cylinder, p.angle, p.position, p.offset) };
    },
  },
});
