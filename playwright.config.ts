// End-to-end tests: a real browser against the real app and server code, with a throwaway database.
// Run with `npm run e2e`. Set E2E_CHROME to a Chrome or Chromium binary to use it instead of Playwright's own download.
import { defineConfig } from '@playwright/test';

const PORT = 8799;
export default defineConfig({
  testDir: 'e2e',
  timeout: 240_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    launchOptions: process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME, args: ['--no-sandbox'] } : {},
  },
  webServer: {
    command: `node --no-warnings scripts/local.ts ${PORT}`,
    url: `http://127.0.0.1:${PORT}/__db`,
    reuseExistingServer: false,
    env: {
      SLANCIO_TEST: '1',
      SLANCIO_ALLOWED:
        'alex@example.com,sam@example.com,new@example.com,phone@example.com,home@example.com,train@example.com,eat@example.com,progress@example.com,study@example.com,demo@example.com,track@example.com,setup@example.com,first@example.com,look@example.com,pick@example.com,quick@example.com,fresh@example.com,dayone@example.com,late@example.com,count@example.com,nowopen@example.com,dayoff@example.com,system@example.com,shortplan@example.com,switches@example.com,eatorder@example.com,weighin@example.com,setupweigh@example.com,mfporder@example.com,firstweigh@example.com,studyloop@example.com,studytoday@example.com,subjects@example.com,studystray@example.com,taper@example.com,prog@example.com,week@example.com,weekplan@example.com,review@example.com,reviewmon@example.com,notify@example.com,notifyno@example.com,notifyios@example.com,notifyskip@example.com,notifyrenew@example.com,notifykey@example.com,notifyout@example.com,habits@example.com,csv@example.com,mealweek@example.com,nav@example.com,navfocus@example.com,sheet@example.com,sheetmenu@example.com,tickfx@example.com,motion@example.com,timein@example.com,notifyback@example.com,sheetstep@example.com,sheetgym@example.com,sheetundo@example.com,sheetswap@example.com,sheetrest@example.com,nowline@example.com,fabpaths@example.com,weekkeys@example.com,gymdays@example.com,habitsleft@example.com,rowdetails@example.com,carry@example.com,restdock@example.com,minimise@example.com,finish@example.com,trainday@example.com,classday@example.com,finishask@example.com,finishall@example.com,narrowsets@example.com,restreload@example.com,skipfocus@example.com,setlook@example.com,futureset@example.com,settingshub@example.com,appearance@example.com,oldberry@example.com,oldnight@example.com,oldsage@example.com,oldocean@example.com,onevalue@example.com,datestep@example.com,backuprows@example.com,featurehomes@example.com,oldroutes@example.com,choicesheets@example.com,onelist@example.com,saveday@example.com,logbody@example.com,narrowrows@example.com,narrowseg@example.com,saveweigh@example.com,setupsteps@example.com,setupskip@example.com,herodata@example.com,heroempty@example.com,herotimer@example.com,weekfills@example.com,privacyph@example.com,narrowtabs@example.com,gfixdata@example.com,gfixmfp@example.com,narrowall@example.com,narrowsetup@example.com,pickgone@example.com,setuphelp@example.com,swipetick@example.com,swipedel@example.com,swipescroll@example.com,swipegym@example.com,swipekeys@example.com,countup@example.com,countstill@example.com,restpulse@example.com,planweek@example.com,planmove@example.com,planblocker@example.com,planmeals@example.com,planallergen@example.com,planfrozen@example.com,restpulsestill@example.com,swipenow@example.com,swipenarrow@example.com,swipepen@example.com,goalswitch@example.com,goalnote@example.com,goalseed@example.com,goalnothanks@example.com,trainerpick@example.com,trainersetup@example.com,coachcards@example.com,coachhurt@example.com,goalend@example.com,goalexam@example.com,planpastfig@example.com,advent@example.com,adventpairs@example.com,adventback@example.com,adventoff@example.com,adventgold@example.com,daypages@example.com,ownweek@example.com,arrows@example.com,macrow@example.com,nownits@example.com,firstrun@example.com,areaswitch@example.com,oldsetup@example.com,hubrows@example.com,oldaddr@example.com,daytoday@example.com,plannerset@example.com,plannerhide@example.com,setupundo@example.com,setuptapsnarrow@example.com,setuptapswide@example.com,workhours@example.com,realtimes@example.com,splitpick@example.com,owndrag@example.com,ownkeys@example.com,cardioplan@example.com,studyplans@example.com,studylog@example.com,studypom@example.com,longname@example.com,segtapsnarrow@example.com,segtapswide@example.com,cardiowhen@example.com,toasttouch@example.com,toastmouse@example.com,toasttap@example.com,toastesc@example.com',
    },
  },
});
