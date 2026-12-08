"""Reference-led large panel profiles; authored geometry, not extracted assets."""
def coherent_roof_uv(node):
    mesh=node.data
    xmin=min(v.co.x for v in mesh.vertices); xmax=max(v.co.x for v in mesh.vertices)
    ymin=min(v.co.y for v in mesh.vertices); ymax=max(v.co.y for v in mesh.vertices)
    uv=mesh.uv_layers['SurfaceUV']
    for face in mesh.polygons:
        if abs(face.normal.z)<.42:continue
        for li in face.loop_indices:
            p=mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv=((p.x-xmin)/max(xmax-xmin,1e-6),(p.y-ymin)/max(ymax-ymin,1e-6))
    return node

def crown_panel(geometry, parent, outline, height, loc=(0,0,0), slot='steel', lower_taper=1.0, top_scale=0.86, top_shift=(0.0,0.0), roof_slope=(0.0,0.0)):
    # Retain the polygon's characteristic clipped corners, with cast chamfers
    # at waist/crown rather than flat box walls or soft capsule blobs.
    rounded=[]
    for i,corner in enumerate(outline):
        a,b=outline[i-1],outline[(i+1)%len(outline)]
        start=(corner[0]*.84+a[0]*.16,corner[1]*.84+a[1]*.16)
        end=(corner[0]*.84+b[0]*.16,corner[1]*.84+b[1]*.16)
        for t in (0,1/3,2/3,1):
            rounded.append(tuple((1-t)**2*start[k]+2*(1-t)*t*corner[k]+t*t*end[k] for k in (0,1)))
    cx=sum(x for x,y in rounded)/len(rounded); cy=sum(y for x,y in rounded)/len(rounded)
    rings=[
        (lower_taper, -height/2, 0.0, 0.0),
        (1.0, -height*.14, 0.0, 0.0),
        (.985, height*.16, .25, .35),
        ((1.0+top_scale)*.5, height*.39, .65, .75),
        (top_scale, height*.50, 1.0, 1.0),
    ]
    vertices=[]
    for scale,z,shift_w,slope_w in rings:
        sx,sy=top_shift[0]*shift_w,top_shift[1]*shift_w
        for x,y in rounded:
            px=cx+sx+(x-cx)*scale
            py=cy+sy+(y-cy)*scale
            pz=z+slope_w*(roof_slope[0]*(px-cx)+roof_slope[1]*(py-cy))
            vertices.append((px,py,pz))
    n=len(rounded); r_last=len(rings)-1
    faces=[tuple(reversed(range(n))),tuple(range(r_last*n,(r_last+1)*n))]
    for r in range(r_last):
        faces += [(r*n+i,r*n+(i+1)%n,(r+1)*n+(i+1)%n,(r+1)*n+i) for i in range(n)]
    return coherent_roof_uv(geometry(parent,vertices,faces,slot,.002,loc=loc,smooth=True))

def mantlet_roof(geometry,parent,ys):
    ratios=[-1.0,-.88,-.62,-.28,0,.28,.62,.88,1.0]
    def half_w(y):
        if y<-.22:
            t=(y+.54)/.32
            return .40+.14*(t*t*(3-2*t))
        if y<.06:
            return .54
        t=min(1.0,(y-.06)/.22)
        return .54-.11*(t*t*(3-2*t))
    def height(y):
        if y<-.18:return .335+(y+.54)*(.105/.36)
        if y<.12:return .44+(y+.18)*(.032/.30)
        return .472-(y-.12)*.14
    def z(r,y):
        curvature=.45+.55*min(1,max(0,(y+.54)/.34))
        return height(y)-.108*(abs(r)**2.05)*curvature
    top=[(r*half_w(y),y,z(r,y)) for y in ys for r in ratios]
    vertices=top+[(x*.96,y,zz-.062) for x,y,zz in top]
    n=len(top); w=len(ratios); rows=len(ys); faces=[]
    for r in range(rows-1):
        for c in range(w-1):
            a=r*w+c; b=a+1; d=(r+1)*w+c; e=d+1
            faces.extend([(a,b,e,d),(n+d,n+e,n+b,n+a)])
    border=list(range(w))+[r*w+w-1 for r in range(1,rows)]+list(range(n-2,n-w-1,-1))+[r*w for r in range(rows-2,0,-1)]
    for i,a in enumerate(border):
        b=border[(i+1)%len(border)]; faces.append((a,n+a,n+b,b))
    return coherent_roof_uv(geometry(parent,vertices,faces,'steel',.002,smooth=True))
