import unittest
from unittest.mock import patch
from release import eligible, read_version, newer, main
import os
import sys


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.env = dict(GITHUB_REF="refs/heads/main", GITHUB_SHA="abc", GITHUB_EVENT_NAME="push",
                        GITHUB_REPOSITORY="example/project", GITHUB_RUN_ID="1")
        self.routes = {"git/ref/heads/main":{"object":{"sha":"abc"}}, "releases/latest":{"tag_name":"v3.1.2"}}

    def test_versions(self):
        for invalid in ["3.01.1","3.1","4.0.0-rc1","1.2.3\n// @version 2.0.0"]:
            with self.assertRaises(ValueError):
                read_version("// @version "+invalid)
        self.assertTrue(newer("3.1.10","3.1.9"))
        self.assertTrue(eligible("3.1.3",self.env,lambda path,optional=False:self.routes.get(path)))
        for v in ["3.1.2","3.0.99"]:
            self.assertFalse(eligible(v,self.env,lambda path,optional=False:self.routes.get(path)))

    def test_replays(self):
        for change in [dict(GITHUB_REF="refs/tags/v3.1.3"), dict(GITHUB_REF="refs/heads/other"),
                       dict(GITHUB_EVENT_NAME="workflow_dispatch"),dict(GITHUB_EVENT_NAME="pull_request"),
                       dict(GITHUB_SHA="older")]:
            self.assertFalse(eligible("3.1.3",{**self.env,**change},lambda path,optional=False:self.routes.get(path)))
        for path in ["git/ref/tags/v3.1.3","releases/tags/v3.1.3"]:
            self.assertFalse(eligible("3.1.3",self.env,lambda key,optional=False:{**self.routes,path:{"id":1}}.get(key)))

    def test_publish_once(self):
        with patch.dict(os.environ,self.env),patch.object(sys,"argv",["release.py","publish"]), \
             patch("release.api",lambda path,optional=False:self.routes.get(path)),patch("release.Path.read_text",return_value="// @version 3.1.3"), \
             patch("release.subprocess.run") as run:
            main()
            self.routes["releases/latest"]={"tag_name":"v3.1.3"}
            main()
            run.assert_called_once()
            self.assertEqual(run.call_args.args[0][:4],["gh","release","create","v3.1.3"])


if __name__=="__main__":
    unittest.main()
