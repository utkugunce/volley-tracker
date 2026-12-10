import unittest

from scripts.sync_volleybox_matches import match_tvf_with_vb


class TestVolleyboxMatchMatching(unittest.TestCase):
    def test_rejects_fixture_with_only_shared_team_words(self):
        tvf_match = {
            "id": "izmir-20261009-056",
            "home_team": "KZY Spor Kulübü U16",
            "away_team": "Alfa Karşıyaka Voleybol Spor Kulübü U16",
            "date": "2026-10-09",
        }
        volleybox_matches = [
            {
                "match_id": "401131",
                "host_name": "Alfa Gaziemir Voleybol Spor Kulübü U16",
                "guest_name": "KZY Bornova Spor Kulübü U16",
                "date": "2026-10-03",
            }
        ]

        matched = match_tvf_with_vb(tvf_match, volleybox_matches, {})

        self.assertIsNone(matched)

    def test_keeps_exact_team_match(self):
        tvf_match = {
            "home_team": "KZY Spor Kulübü U16",
            "away_team": "Alfa Karşıyaka Voleybol Spor Kulübü U16",
            "date": "2026-10-09",
        }
        volleybox_match = {
            "match_id": "401132",
            "host_name": "KZY Spor Kulübü U16",
            "guest_name": "Alfa Karşıyaka Voleybol Spor Kulübü U16",
            "date": "2026-10-09",
        }

    def test_matches_a_team_with_vb_base_team_for_city_clubs(self):
        tvf_match = {
            "home_team": "Düzce Voleybol SK - A U18",
            "away_team": "Düzce 1907 Spor Kulübü U18",
            "date": "2026-10-07",
        }
        volleybox_match = {
            "match_id": "404256",
            "host_name": "Düzce Voleybol SK U18",
            "guest_name": "Düzce 1907 Spor Kulübü U18",
            "date": "2026-10-07",
        }

        matched = match_tvf_with_vb(tvf_match, [volleybox_match], {})

        self.assertIs(matched, volleybox_match)

    def test_rejects_b_team_with_vb_base_team(self):
        tvf_match = {
            "home_team": "Düzce Voleybol SK - B U18",
            "away_team": "Düzce 1907 Spor Kulübü U18",
            "date": "2026-10-07",
        }
        volleybox_match = {
            "match_id": "404256",
            "host_name": "Düzce Voleybol SK U18",
            "guest_name": "Düzce 1907 Spor Kulübü U18",
            "date": "2026-10-07",
        }

        matched = match_tvf_with_vb(tvf_match, [volleybox_match], {})

        self.assertIsNone(matched)

    def test_rate_limit_circuit_breaker_stops_subsequent_fetches(self):
        from unittest.mock import MagicMock, patch
        import scripts.sync_volleybox_matches as svm

        svm.reset_rate_limit_state()
        mock_resp = MagicMock(status_code=429, text="Error 1015 You are being rate limited")
        mock_client = MagicMock()
        mock_client.get.return_value = mock_resp

        with patch.object(svm, "ensure_scraper_dependencies"), \
             patch.object(svm, "HAS_CURL_CFFI", True), \
             patch.object(svm, "get_cffi_client", return_value=mock_client):
            res1 = svm.fetch_volleybox_tournament_matches("https://women.volleybox.net/women-test-o99999")
            res2 = svm.fetch_volleybox_tournament_matches("https://women.volleybox.net/women-test-o99998")

        self.assertEqual(res1, [])
        self.assertEqual(res2, [])
        self.assertEqual(mock_client.get.call_count, 1)
        svm.reset_rate_limit_state()


if __name__ == "__main__":
    unittest.main()

