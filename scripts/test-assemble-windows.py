#!/usr/bin/env python3
import importlib.util, pathlib, tempfile, zipfile, struct, unittest
spec=importlib.util.spec_from_file_location("assembler",pathlib.Path(__file__).with_name("assemble-windows.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def pe(machine=0x8664):
    a=bytearray(128);a[:2]=b"MZ";struct.pack_into("<I",a,60,64);a[64:68]=b"PE\0\0";struct.pack_into("<H",a,68,machine);struct.pack_into("<H",a,88,0x20b);return bytes(a)
def fixture(prefix="Windows/"):
    return {prefix+"LumaStageUE.exe":pe(),prefix+"LumaStageUE/Binaries/Win64/LumaStageUE.exe":pe(),prefix+"Engine/Binaries/ThirdParty/example.dll":b"structural-fixture",prefix+"LumaStageUE/Content/Paks/game.pak":b"fake",prefix+"LumaStageUE/Content/Paks/game.utoc":b"fake",prefix+"LumaStageUE/Content/Paks/game.ucas":b"fake"}
class Layout(unittest.TestCase):
    def write(self,d,rows):
        p=pathlib.Path(d)/"test.zip"
        with zipfile.ZipFile(p,"w") as z:
            for n,b in rows.items():z.writestr(n,b)
        return p
    def test_root(self):
        with tempfile.TemporaryDirectory() as d:
            with m.Files(self.write(d,fixture())) as f: self.assertEqual(m.locate_backend(f)[0],"Windows/")
    def test_missing_backend(self):
        with tempfile.TemporaryDirectory() as d:
            with m.Files(self.write(d,{"electron.exe":pe()})) as f,self.assertRaises(ValueError):m.locate_backend(f)
    def test_missing_ucas(self):
        r=fixture();del r["Windows/LumaStageUE/Content/Paks/game.ucas"]
        with tempfile.TemporaryDirectory() as d:
            with m.Files(self.write(d,r)) as f,self.assertRaises(ValueError):m.locate_backend(f)
    def test_bad_pe(self):
        r=fixture();r["Windows/LumaStageUE.exe"]=pe(0x14c)
        with tempfile.TemporaryDirectory() as d:
            with m.Files(self.write(d,r)) as f,self.assertRaises(ValueError):m.locate_backend(f)
    def test_duplicate_roots(self):
        with tempfile.TemporaryDirectory() as d:
            with m.Files(self.write(d,{**fixture("a/"),**fixture("b/")})) as f,self.assertRaises(ValueError):m.locate_backend(f)
    def test_unsafe(self):
        for n in ["../evil","a/../../evil","x:evil","a\\b","/abs","NUL.txt","trailing."]:
            with tempfile.TemporaryDirectory() as d,self.assertRaises(ValueError):m.Files(self.write(d,{n:b"1"}))
    def test_case_collision(self):
        with tempfile.TemporaryDirectory() as d,self.assertRaises(ValueError):m.Files(self.write(d,{"a.exe":b"1","A.EXE":b"2"}))
    def test_actual_frontend(self):
        self.assertEqual(m.verify_frontend(m.ROOT/"frontend"),"2.0.0-ue5.alpha.1")
if __name__=="__main__":unittest.main(verbosity=2)
