"""Reference-led large panel profiles; authored geometry, not extracted assets."""
def coherent_roof_uv(node):
    mesh=node.data
    xmin=min(v.co.x for v in mesh.vertices); xmax=max(v.co.x for v in mesh.vertices)
    ymin=min(v.co.y for v in mesh.vertices); ymax=max(v.co.y for v in mesh.vertices)
    uv=mesh.uv_layers['SurfaceUV']
    for face in mesh.polygons:
        if abs(face.normal.z)<.5:continue
        for li in face.loop_indices:
            p=mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv=((p.x-xmin)/max(xmax-xmin,1e-6),(p.y-ymin)/max(ymax-ymin,1e-6))
    return node

def crown_panel(geometry, parent, outline, height, loc=(0,0,0), slot='steel'):
    # Retain the polygon's characteristic clipped corners, with small cast
    # radii rather than smoothing the whole silhouette into a capsule.
    rounded=[]
    for i,corner in enumerate(outline):
        a,b=outline[i-1],outline[(i+1)%len(outline)]
        start=(corner[0]*.84+a[0]*.16,corner[1]*.84+a[1]*.16)
        end=(corner[0]*.84+b[0]*.16,corner[1]*.84+b[1]*.16)
        for t in (0,1/3,2/3,1):
            rounded.append(tuple((1-t)**2*start[k]+2*(1-t)*t*corner[k]+t*t*end[k] for k in (0,1)))
    cx=sum(x for x,y in rounded)/len(rounded); cy=sum(y for x,y in rounded)/len(rounded)
    rings=[(1,-height/2),(.995,height*.12),(.96,height*.40),(.88,height*.5)]
    vertices=[(cx+(x-cx)*scale,cy+(y-cy)*scale,z) for scale,z in rings for x,y in rounded]
    n=len(rounded)
    faces=[tuple(reversed(range(n))),tuple(range(3*n,4*n))]
    for r in range(3):
        faces += [(r*n+i,r*n+(i+1)%n,(r+1)*n+(i+1)%n,(r+1)*n+i) for i in range(n)]
    return coherent_roof_uv(geometry(parent,vertices,faces,slot,.002,loc=loc,smooth=True))

def mantlet_roof(geometry,parent,ys):
    xs=[-.52,-.46,-.32,0,.32,.46,.52]
    def height(y):
        if y<-.18:return .34+(y+.54)*(.09/.36)
        if y<.18:return .43+(y+.18)*(.025/.36)
        return .455-(y-.18)*.10
    def z(x,y):
        curvature=min(1,max(0,(y+.54)/.36))
        return height(y)-.065*(x/.52)**2*curvature
    top=[(x,y,z(x,y)) for y in ys for x in xs]
    vertices=top+[(x,y,z-.055) for x,y,z in top]
    n=len(top); w=len(xs); rows=len(ys); faces=[]
    for r in range(rows-1):
        for c in range(w-1):
            a=r*w+c; b=a+1; d=(r+1)*w+c; e=d+1
            faces.extend([(a,b,e,d),(n+d,n+e,n+b,n+a)])
    border=list(range(w))+[r*w+w-1 for r in range(1,rows)]+list(range(n-2,n-w-1,-1))+[r*w for r in range(rows-2,0,-1)]
    for i,a in enumerate(border):
        b=border[(i+1)%len(border)]; faces.append((a,n+a,n+b,b))
    return coherent_roof_uv(geometry(parent,vertices,faces,'steel',.002,smooth=True))
