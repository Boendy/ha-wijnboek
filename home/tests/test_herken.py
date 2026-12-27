"""Draaien: python3 home/tests/test_herken.py. Alle namen en afspraken zijn verzonnen."""
import os
import sys
import unittest
from datetime import datetime

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))
import herken as H

KIND = ["Fien", "Bo"]


def a(titel, op, tijd="08:00", eind="09:00", reeks=None, normaal=None, vervallen=False):
    return {"agenda": "g", "id": titel + op, "titel": titel, "op": op, "tijd": tijd, "eindOp": op, "eind": eind, "reeks": reeks, "normaal": normaal,
            "vervallen": vervallen, "plek": "", "home": None}


class Test(unittest.TestCase):
    def test_om_wie_het_gaat(self):
        kinderen, groten = ["Fien", "Bo"], ["Tom", "Anna"]
        self.assertEqual([H.kinderen_in(t, kinderen) for t in ("Kids tandarts", "Bo voetbal | kids mee", "Tom OR")], [["Fien", "Bo"], ["Bo"], []])
        self.assertEqual([H.grote_in(t, groten) for t in ("Anna OR", "Opa rijden | Tom brengt", "Anna eten | Tom haalt", "Oma jarig")], [["Anna"], ["Tom"], ["Anna"], []])

    def test_soort(self):
        for titel, soort in {"Fien toets Engels": "toets", "Fien huiswerk | taal 6": "huiswerk", "Bo feestje | oppas oma": "feestje", "Fien potjes mee": "mee",
                             "Oma jarig": "verjaardag", "Rood - Wit (2-1)": "wedstrijd", "Fien hockey": "afspraak", "Bo gastles over toetsenbord": "afspraak"}.items():
            self.assertEqual(H.soort(titel, KIND), soort, titel)
        self.assertEqual(H.namen_in("Fien en Bo tandarts | Anna gaat mee", KIND), KIND)
        self.assertEqual(H.namen_in("Bowlen", KIND), [])
        self.assertEqual(H.vak("Fien toets Engels", KIND), "Engels")
        self.assertEqual(H.vak("Fien toets | Topo 3", KIND), "Topo 3")

    def test_wie_doet(self):
        p = ["Anna", "Tom"]
        self.assertEqual(H.wie_doet("Fien hockey | Tom brengt, oma haalt", p), [("Tom", "brengen")])
        self.assertEqual(H.wie_doet("Fien hockey | anna brengt en haalt", p), [("Anna", "brengen"), ("Anna", "halen")])
        self.assertEqual(H.wie_doet("Wedstrijd | Tom gaat mee", p), [("Tom", "erbij")])
        self.assertEqual(H.wie_doet("Tomaat brengt geluk", p), [])

    def test_titel_heen_en_terug(self):
        t = H.erbij("Fien hockey", "Tom brengt")
        self.assertEqual(t, "Fien hockey | Tom brengt")
        self.assertEqual(H.erbij(t, "tom brengt"), t)
        t2 = H.erbij(t, "oma haalt")
        self.assertEqual(t2, "Fien hockey | Tom brengt, oma haalt")
        self.assertEqual(H.zonder_rit(t2, "brengen", "Tom"), "Fien hockey | oma haalt")
        self.assertEqual(H.zonder_rit(t, "brengen", "Tom"), "Fien hockey")

    def test_wie(self):
        t = H.met_rit("Oma tuin", "doen", "Tom")
        self.assertEqual(t, "Oma tuin | wie: Tom")
        self.assertEqual(H.met_rit(t, "doen", "Anna"), "Oma tuin | wie: Tom en Anna")
        self.assertEqual(H.met_rit("Oma tuin | Tom doet", "doen", "Tom"), t)  # zo stond het eerst
        self.assertEqual(H.wie_doet("Oma tuin | wie: Tom en opa", ["Tom", "Anna"]), [("Tom", "doen")])
        self.assertEqual((H.rit("Oma tuin | Tom doet", "doen"), H.rit("Oma tuin | wie: Tom en Anna", "doen")), ("Tom", "Tom en Anna"))
        self.assertEqual(H.zonder_rit("Oma tuin | wie: Tom en Anna, laarzen", "doen", "tom"), "Oma tuin | wie: Anna, laarzen")
        self.assertEqual(H.zonder_rit("Oma tuin | wie: Tom en Anna", "doen"), "Oma tuin")

    def test_wie_brengt_en_haalt(self):
        t = H.met_rit("Fien hockey | veld 2", "brengen", "Tom")
        t = H.met_rit(t, "halen", "oma Riet")
        self.assertEqual(t, "Fien hockey | veld 2, Tom brengt, oma Riet haalt")
        self.assertEqual((H.rit(t, "brengen"), H.rit(t, "halen"), H.rit("Fien hockey | veld 2", "halen")), ("Tom", "oma Riet", None))
        self.assertEqual(H.met_rit(t, "halen", "Anna"), "Fien hockey | veld 2, Tom brengt, Anna haalt")  # in de plaats van
        self.assertEqual(H.met_rit("Bo judo | Tom brengt en haalt", "halen", "opa"), "Bo judo | Tom brengt, opa haalt")
        self.assertEqual(H.met_rit("Bo judo | Tom gaat mee", "erbij", "Anna"), "Bo judo | Tom gaat mee, Anna gaat mee")
        self.assertEqual(H.zonder_rit("Bo judo | Tom brengt en haalt", "brengen"), "Bo judo | Tom haalt")

    def test_anders_dan_normaal(self):
        los = [a("Bo hockey", d, "16:20") for d in ("2027-01-06", "2027-01-13", "2027-01-20")]
        reeks = [a("Kids gym", "2027-01-11", reeks="r"), a("Fien hockey", "2027-01-14", "17:00", reeks="s", normaal=("2027-01-14", "16:30")),
                 a("Fien dans", "2027-01-15", reeks="d", normaal=("2027-01-13", "16:30")), a("Fien dans", "2027-01-20", reeks="d", vervallen=True)]
        uit = {x["id"]: x for x in H.beoordeel([*los, *reeks, a("Fien potjes mee", "2027-01-11"), a("Fien toets Engels", "2027-01-22"),
                                                a("Bo schaken", "2027-01-11")], {"bo schaken": True}, KIND)}
        anders = {i: x["reden"] for i, x in uit.items() if x["anders"]}
        self.assertEqual(anders, {"Fien hockey2027-01-14": "Normaal om 16:30", "Fien dans2027-01-15": "Normaal op woensdag",
                                  "Fien dans2027-01-20": "Gaat deze keer niet door", "Fien potjes mee2027-01-11": "", "Fien toets Engels2027-01-22": ""})

    def test_herhaling(self):
        for soort in H.HERHAAL:  # wat home maakt, leest het ook weer terug
            for tijd in (None, "18:00"):
                for tot in (None, "2027-07-15"):
                    self.assertEqual(H.lees_herhaling(H.herhaling(soort, tot, tijd), "2027-01-12"), {"herhaal": soort, "tot": tot})
        self.assertEqual(H.herhaling("week", "2027-07-15", "18:00"), ["RRULE:FREQ=WEEKLY;UNTIL=20270715T215959Z"])
        self.assertEqual(H.lees_herhaling(["RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TU"], "2027-01-12"), {"herhaal": "week", "tot": None})
        self.assertEqual(H.lees_herhaling(["RRULE:FREQ=WEEKLY;BYDAY=TU,TH"], "2027-01-12")["herhaal"], "anders")
        self.assertEqual(H.met_einde(["EXDATE:20270119", "RRULE:FREQ=WEEKLY;COUNT=9"], "2027-02-02", None), ["EXDATE:20270119", "RRULE:FREQ=WEEKLY;UNTIL=20270202"])
        self.assertEqual(H.andere_dag(["RRULE:FREQ=WEEKLY;BYDAY=TU,TH"], "2027-01-12", "2027-01-13"), ["RRULE:FREQ=WEEKLY;BYDAY=WE,TH"])
        self.assertRaises(ValueError, H.andere_dag, ["RRULE:FREQ=MONTHLY;BYDAY=2TU"], "2027-01-12", "2027-01-13")

    def test_oefenplan(self):
        nu = datetime(2027, 1, 12, 20, 0, tzinfo=H.TZ)
        plan = H.oefenplan("2027-01-22", nu, [a("Overleg", "2027-01-21", "18:00", "19:00")])
        self.assertEqual([p["op"] for p in plan], ["2027-01-15", "2027-01-18", "2027-01-21"])
        self.assertEqual(plan[-1]["tijd"], "19:15")
        self.assertEqual(H.oefenplan("2027-01-13", nu, []), [])  # vanavond is het te laat
        self.assertEqual(len(H.oefenplan("2027-01-14", nu, [])), 1)

    def test_uit_google(self):
        e = {"id": "x", "summary": "Bo dans", "start": {"dateTime": "2027-01-15T15:30:00Z"}, "end": {"dateTime": "2027-01-15T16:30:00Z"},
             "recurringEventId": "r", "originalStartTime": {"dateTime": "2027-01-15T15:30:00Z"}, "status": "confirmed"}
        x = H.uit_google(e, "g")
        self.assertEqual((x["op"], x["tijd"], x["eind"], x["normaal"]), ("2027-01-15", "16:30", "17:30", None))
        dag = H.uit_google({"id": "y", "summary": "Kamp", "start": {"date": "2027-06-01"}, "end": {"date": "2027-06-04"}}, "g")
        self.assertEqual((dag["tijd"], dag["eindOp"]), (None, "2027-06-03"))


if __name__ == "__main__":
    unittest.main()
