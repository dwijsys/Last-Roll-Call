"""Deterministic original pixel assets. Pure Python; no external art or dependencies."""
import os, random, struct, zlib, math
ROOT=os.path.join(os.path.dirname(__file__),'..','client','public','assets')
os.makedirs(ROOT,exist_ok=True)
class Image:
 def __init__(self,w,h):self.w=w;self.h=h;self.p=bytearray(w*h*4)
 def pixel(self,x,y,c):
  if 0<=x<self.w and 0<=y<self.h:
   i=(int(y)*self.w+int(x))*4;self.p[i:i+4]=bytes(c if len(c)==4 else (*c,255))
 def rect(self,x,y,w,h,c):
  for yy in range(int(y),int(y+h)):
   for xx in range(int(x),int(x+w)):self.pixel(xx,yy,c)
 def line(self,x1,y1,x2,y2,c):
  n=max(abs(x2-x1),abs(y2-y1),1)
  for t in range(n+1):self.pixel(round(x1+(x2-x1)*t/n),round(y1+(y2-y1)*t/n),c)
 def save(self,name):
  def chunk(t,d):return struct.pack('!I',len(d))+t+d+struct.pack('!I',zlib.crc32(t+d)&0xffffffff)
  raw=b''.join(b'\0'+self.p[y*self.w*4:(y+1)*self.w*4] for y in range(self.h))
  with open(os.path.join(ROOT,name),'wb') as f:f.write(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',self.w,self.h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))
r=random.Random(1905)
tile=Image(32*10,32)
colors=[(54,65,64),(43,61,63),(63,52,41),(57,61,57),(38,55,54),(37,48,44),(47,47,51),(21,32,34),(35,43,42),(52,64,61)]
for k,c in enumerate(colors):
 for y in range(32):
  for x in range(32):
   n=r.randint(-7,7);edge=-12 if x in (0,31) or y in (0,31) else 0
   if k==2:edge=-14 if x%8==0 else 0
   if k in (7,8):edge=-15 if y%8==0 or (x+(16 if y//8%2 else 0))%24==0 else 0
   tile.pixel(k*32+x,y,tuple(max(0,v+n+edge) for v in c))
 for j in range(10):
  x=r.randrange(2,29);y=r.randrange(2,29);tile.line(k*32+x,y,k*32+min(30,x+r.randrange(1,4)),min(30,y+2),tuple(max(0,v-13)for v in c))
tile.save('tiles.png')
# 64x64 furniture atlas: desks, computers, bookshelves, beds, lockers, pipes, planters, servers, debris.
im=Image(64*9,64)
for k in range(9):
 ox=k*64
 def rect(x,y,w,h,c):im.rect(ox+x,y,w,h,c)
 def line(x,y,xx,yy,c):im.line(ox+x,y,ox+xx,yy,c)
 rect(5,9,55,49,(0,0,0,65))
 if k in (0,1):
  rect(6,13,50,32,(26,21,17));rect(7,10,48,29,(91,69,45));rect(9,12,44,24,(75,60,43));rect(8,40,5,10,(29,28,24));rect(49,40,5,10,(29,28,24))
  for y in [17,23,31]:line(10,y,50,y,(85,68,46))
  rect(20,48,23,9,(24,31,30));rect(18,47,3,12,(45,50,45));rect(43,47,3,12,(45,50,45))
  if k==0:rect(13,17,12,16,(133,134,112));line(15,21,22,21,(62,77,68));rect(33,16,12,9,(32,48,43))
  else:
   rect(20,8,23,20,(16,29,30));rect(22,10,19,14,(46,123,123));rect(24,12,14,10,(53,157,150));rect(25,14,6,1,(131,210,186));rect(23,31,18,5,(63,75,69));rect(22,29,20,2,(92,98,84))
 elif k==2:
  rect(7,4,50,51,(34,24,18));rect(10,7,44,44,(19,21,19))
  for y in [8,23,38]:
   for x in range(12,52,4):
    c=r.choice([(94,62,41),(54,79,73),(88,80,53),(71,43,37)]);rect(x,y+r.randrange(3),3,12,c);rect(x,y+3,2,1,(137,117,76))
   rect(9,y+13,46,3,(83,58,36))
  rect(7,4,4,51,(86,62,39));rect(53,4,4,51,(61,42,27))
 elif k==3:
  rect(12,4,37,54,(37,40,36));rect(15,8,31,45,(82,88,75));rect(17,11,26,9,(137,136,111));rect(15,24,31,29,(50,70,67));rect(18,24,3,28,(66,84,77));rect(15,54,31,4,(29,41,38))
 elif k==4:
  rect(8,3,47,53,(28,40,40));rect(10,5,21,48,(53,70,65));rect(33,5,20,48,(44,61,58))
  for x in [13,36]:
   for y in range(9,18,3):rect(x,y,13,1,(20,36,34))
   rect(x+10,28,2,5,(141,129,90))
 elif k==5:
  rect(4,20,56,12,(24,40,33));rect(4,22,56,3,(72,91,63));rect(4,30,56,2,(13,25,23));rect(18,8,12,47,(43,66,48));rect(20,8,3,47,(76,96,64));rect(14,31,20,4,(92,60,43));rect(23,28,3,11,(119,73,45));rect(45,18,4,17,(58,71,55))
 elif k==6:
  rect(7,15,49,36,(41,49,44));rect(9,17,45,30,(28,36,27));
  for j in range(100):
   x=r.randint(7,55);y=r.randint(7,44);rect(x,y,3,2,r.choice([(32,61,42),(47,72,43),(65,79,45),(29,48,35)]))
 elif k==7:
  rect(10,2,43,56,(17,28,30));rect(13,5,37,50,(39,51,51))
  for y in range(8,49,8):
   rect(15,y,33,6,(17,30,32));rect(18,y+2,2,2,(90,175,149));rect(23,y+2,2,2,(181,104,51));rect(31,y+2,13,1,(50,69,65))
 else:
  for j in range(18):
   x=r.randint(4,52);y=r.randint(10,51);rect(x,y,r.randint(2,9),r.randint(2,6),r.choice([(66,67,55),(83,86,69),(36,49,44),(91,85,62)]))
im.save('props.png')
# Realistic small students: 7-pixel head, 30-pixel body; 4 directions x 16 animation frames.
for ch in range(5):
 im=Image(32*16,48*4);coat=[(58,72,78),(104,52,45),(77,83,52),(58,63,78),(30,35,35)][ch]
 for d in range(4):
  for f in range(16):
   ox=f*32;oy=d*48;bob=1 if f in [2,4,6,8] else 0;hidden=f==12;captured=f==13;lean=2 if f in [9,10,11] else 0
   def rr(x,y,w,h,c):im.rect(ox+x,oy+y+bob,w,h,c)
   rr(6,42,20,3,(0,0,0,70));skin=(147,112,80) if ch<4 else (61,56,45)
   stride=2 if f in [2,3,6,7] else -2 if f in [4,5,8] else 0
   rr(10,29,5,12-stride,(28,37,39));rr(17,29,5,12+stride,(24,32,36));rr(9,40-stride,7,3,(75,76,65));rr(17,40+stride,7,3,(62,67,62))
   rr(9+lean,15,14,17,tuple(max(0,v-15)for v in coat));rr(11+lean,15,10,16,coat);rr(12+lean,17,2,12,tuple(v+18 for v in coat));rr(6+lean,17,4,13,coat);rr(23,18,3,10,coat);rr(7+lean,29,3,4,skin);rr(23,28,3,3,skin)
   rr(12+lean,7,8,10,skin);rr(11+lean,5,10,6,(22,24,24));rr(12+lean,4,7,2,(38,37,32));rr(11+lean,7,2,7,(26,26,24));rr(19+lean,7,2,5,(23,25,24))
   if d==0:rr(13,16,8,2,(122,108,84));rr(14,13,1,1,(25,26,23));rr(18,13,1,1,(25,26,23))
   if d==1:rr(11,17,12,14,(33,42,40));rr(13,18,8,10,(64,69,57));rr(13,25,8,2,(28,37,36));rr(11,5,10,9,(24,26,26))
   if d in [2,3]:rr(9 if d==2 else 18,18,6,12,(38,47,43));rr(10 if d==2 else 19,19,4,8,(67,70,56));rr(19 if d==2 else 11,10,2,5,skin)
   rr(25 if d!=3 else 4,26,3,6,(103,98,75));rr(25 if d!=3 else 4,26,3,2,(213,195,124))
   if ch==4:
    rr(10,4,12,5,(18,24,23));rr(9,8,3,10,(20,27,26));rr(21,8,3,10,(19,25,25));rr(13,12,2,2,(229,99,38));rr(18,12,2,2,(229,99,38));rr(25,29,2,12,(90,66,46));rr(23,37,6,4,(123,55,35))
   if hidden:rr(9,23,15,14,(25,41,39))
   if captured:rr(7,29,20,10,(38,49,48));rr(8,25,17,3,(104,74,44))
   if f==14:rr(6,21,4,3,(139,177,148));rr(24,21,4,3,(139,177,148))
 im.save('evaluator.png' if ch==4 else f'student-{ch}.png')
print('Generated tiles, furniture, four animated students, and Evaluator in '+ROOT)
