"""Build the LumaStage macOS icon directly from a parametric vector mark. Requires Pillow."""
from PIL import Image,ImageDraw
import math,pathlib
def draw(s):
 im=Image.new('RGBA',(s,s))
 d=ImageDraw.Draw(im)
 def pt(x,y):return round(x*s/1024),round(y*s/1024)
 d.rounded_rectangle([pt(80,80),pt(944,944)],radius=round(s*.189),fill='#252932',outline='#555a64',width=max(1,s//188))
 for r,c in [(334,'#17191d'),(318,'#393d42'),(312,'#121419')]:
  d.ellipse([pt(512-r,512-r),pt(512+r,512+r)],fill=c)
 def polar(r,a):
  a=a*math.pi/180
  return pt(512+r*math.cos(a),512+r*math.sin(a))
 for i,c in enumerate(['#c4e97d','#acd489','#94bfa2','#a8cf98','#d4f686','#e4ffa2']):
  a=i*60-60
  d.polygon([polar(284,a+j) for j in range(58)]+[polar(124,a+97),polar(124,a+41)],fill=c)
 d.ellipse([pt(424,424),pt(600,600)],fill='#272e33')
 d.ellipse([pt(448,446),pt(498,496)],fill='#778384')
 return im
draw(3072).resize((1024,1024),Image.Resampling.LANCZOS).save(pathlib.Path(__file__).with_name('AppIcon.icns'))

